# Tests the same production image locally using an isolated PostgreSQL with TLS.
# No accesses to Render and no modification of the development or hosted database.
$ErrorActionPreference='Stop'
$project='medislot-hosted-smoke-'+[Guid]::NewGuid().ToString('N').Substring(0,8)
$compose=Join-Path $PSScriptRoot 'compose.hosted-smoke.yml'
$oldDb=$env:MEDISLOT_SMOKE_DB_PASSWORD;$oldLogin=$env:MEDISLOT_SMOKE_LOGIN_PASSWORD
$env:MEDISLOT_SMOKE_DB_PASSWORD=[Guid]::NewGuid().ToString('N')
$env:MEDISLOT_SMOKE_LOGIN_PASSWORD=[Guid]::NewGuid().ToString('N')
try{
    docker image inspect medislot-hosted:local --format '{{.Id}}'
    if($LASTEXITCODE-ne 0){throw 'Build medislot-hosted:local before testing.'}
    docker compose -p $project -f $compose up -d
    if($LASTEXITCODE-ne 0){throw 'Compose failed.'}
    $base='http://127.0.0.1:5097'
    Write-Host "Testing isolated API: $base"
    $healthy=$false
    for($i=0;$i-lt 45;$i++){
        try{if((Invoke-RestMethod -Uri "$base/health" -TimeoutSec 3).status-eq 'ok'){$healthy=$true;break}}catch{}
        Start-Sleep -Seconds 2
    }
    if(!$healthy){throw 'Hosted image did not become healthy.'}
    Write-Host 'PASS: Hosted API and PostgreSQL TLS health check.' -ForegroundColor Green
    $page=Invoke-WebRequest -Uri "$base/login" -UseBasicParsing -TimeoutSec 10
    if($page.StatusCode-ne 200 -or $page.Content-notmatch 'MediSlot'){throw 'Frontend SPA failed.'}
    Write-Host 'PASS: Hosted Angular deep link.' -ForegroundColor Green
    $status=0
    try{$status=(Invoke-WebRequest -Uri "$base/api/auth/me" -UseBasicParsing -TimeoutSec 10).StatusCode}catch{if($_.Exception.Response){$status=[int]$_.Exception.Response.StatusCode}else{throw}}
    if($status-ne 401){throw "Expected unauthorized API request to return 401, received $status."}
    Write-Host 'PASS: Hosted API anonymous access rejected.' -ForegroundColor Green
    $login=Invoke-WebRequest -Uri "$base/api/auth/login" -Method Post -UseBasicParsing -Headers @{'X-MediSlot-CSRF'='1'} -ContentType 'application/json' -Body (@{usuario='secretaria.demo';contrasena=$env:MEDISLOT_SMOKE_LOGIN_PASSWORD}|ConvertTo-Json -Compress) -TimeoutSec 10
    $cookie=[string]($login.Headers['Set-Cookie'] -join '; ')
    if($login.StatusCode-ne 200 -or $cookie-notmatch '(?i)\bsecure\b' -or $cookie-notmatch '(?i)\bhttponly\b' -or $cookie-notmatch '(?i)samesite=strict'){throw 'Hosted authentication or cookie flags failed.'}
    Write-Host 'PASS: Hosted login and Secure HttpOnly SameSite cookie (value not printed).' -ForegroundColor Green
    Write-Host 'PASS: Hosted production image works with isolated PostgreSQL TLS.' -ForegroundColor Green
}catch{
    Write-Host 'Hosted startup diagnostics:' -ForegroundColor Yellow
    docker compose -p $project -f $compose ps -a
    docker compose -p $project -f $compose logs --tail 100 db api
    throw
}finally{
    docker compose -p $project -f $compose down -v | Out-Null
    $env:MEDISLOT_SMOKE_DB_PASSWORD=$oldDb;$env:MEDISLOT_SMOKE_LOGIN_PASSWORD=$oldLogin
}
