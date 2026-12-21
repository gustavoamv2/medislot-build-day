$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$oldPort=$env:MEDISLOT_API_PORT;$oldReset=$env:MEDISLOT_ALLOW_DEMO_RESET;$oldDb=$env:MEDISLOT_DB_NAME
$env:MEDISLOT_API_PORT='5086';$env:MEDISLOT_ALLOW_DEMO_RESET='true';$env:MEDISLOT_DB_NAME='medislot_demo'
$base='http://127.0.0.1:5086'
$project="medislot-be06-$([guid]::NewGuid().ToString('N').Substring(0,8))"
function Check($condition,[string]$message){if(-not $condition){throw "FAIL: $message"};Write-Host "PASS: $message" -ForegroundColor Green}
function Wait-Api {
    for($i=0;$i-lt 60;$i++){
        try{if((Invoke-RestMethod -Uri "$base/health" -TimeoutSec 2).status-eq 'ok'){return}}catch{}
        Start-Sleep -Seconds 2
    }
    docker compose -p $project -f backend/compose.yml logs --tail 80 api
    throw 'API unavailable.'
}
function Query([string]$sql){
    $result=$sql | docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
    if($LASTEXITCODE-ne 0){throw 'SQL verification failed.'}
    return ($result | Out-String).Trim()
}
function Snapshot {
    Query @'
SELECT md5((SELECT jsonb_agg(to_jsonb(p) ORDER BY p."PatientId") FROM "PatientProfiles" p)::text ||
           (SELECT jsonb_agg(to_jsonb(p) ORDER BY p."ProfessionalId") FROM "ProfessionalProfiles" p)::text);
'@
}
Push-Location $root
try {
    docker compose -p $project -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw 'Compose failed.'}
    Wait-Api
    $counts=Query @'
SELECT (SELECT count(*) FROM "Appointments") || ',' ||
       (SELECT count(*) FROM "WaitEntries") || ',' ||
       (SELECT count(*) FROM "AttendanceHistory") || ',' ||
       (SELECT count(*) FROM "Patients") || ',' ||
       (SELECT count(*) FROM "PatientProfiles") || ',' ||
       (SELECT count(*) FROM "Professionals") || ',' ||
       (SELECT count(*) FROM "ProfessionalProfiles");
'@
    Check ($counts-eq '153,40,396,132,132,8,8') 'Original counts and one profile per patient/professional'
    $catalogCounts=Query @'
SELECT (SELECT count(*) FROM "Slots") || ',' || (SELECT count(*) FROM "Specialties") || ',' ||
       (SELECT count(*) FROM "ConsultationTypes") || ',' || (SELECT count(*) FROM "IdentifierTypes") || ',' ||
       (SELECT count(*) FROM "Regions") || ',' || (SELECT count(*) FROM "Communes");
'@
    Check ($catalogCounts-eq '0,76,2,7,16,346') 'BE-01 baseline slots and official catalog counts'
    $bad=Query @'
SELECT count(*) FROM "PatientProfiles" WHERE NOT "IsSynthetic" OR "Email" NOT LIKE '%@example.invalid'
  OR "Phone" IS NOT NULL OR "GivenNames" = '' OR "FamilyName" = '' OR "SecondFamilyName" = '';
'@
    Check ($bad-eq '0') 'Synthetic identity and non-routable contacts only'
    $first=Snapshot
    Check ($first-match '^[a-f0-9]{32}$') 'Stable identity snapshot created'
    docker compose -p $project -f backend/compose.yml restart api
    if($LASTEXITCODE-ne 0){throw 'Restart failed.'}
    Wait-Api
    Check ((Snapshot)-eq $first) 'Profiles survive restart unchanged'
    Invoke-RestMethod -Method Post -Uri "$base/api/demo/reiniciar" -TimeoutSec 45 -Headers @{'X-Usuario-Id'='SEC-DEMO-01';'Idempotency-Key'=[guid]::NewGuid().ToString('N')} | Out-Null
    Check ((Snapshot)-eq $first) 'Demo reset regenerates the same profiles'
    Write-Host 'PASS: BE-06 administrative profile migration and seed.' -ForegroundColor Green
} finally {
    docker compose -p $project -f backend/compose.yml down
    $env:MEDISLOT_API_PORT=$oldPort;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset;$env:MEDISLOT_DB_NAME=$oldDb
    Pop-Location
}
