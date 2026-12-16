$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location $root
try {
    docker compose -f backend/compose.yml up --build -d
    if ($LASTEXITCODE -ne 0) { throw "Falló la construcción o inicio de Compose." }
    function Wait-Api {
        for ($i = 0; $i -lt 60; $i++) {
            try {
                $health = Invoke-RestMethod -Uri 'http://127.0.0.1:5080/health' -TimeoutSec 2
                if ($health.status -eq 'ok') { return }
            } catch {}
            Start-Sleep -Seconds 2
        }
        docker compose -f backend/compose.yml logs --tail 100 api
        throw "API no disponible; revisar log."
    }
    function Read-Counts {
        $sql = @'
SELECT
 (SELECT count(*) FROM "Appointments") || ',' ||
 (SELECT count(*) FROM "WaitEntries") || ',' ||
 (SELECT count(*) FROM "AttendanceHistory") || ',' ||
 (SELECT count(*) FROM "Patients") || ',' ||
 (SELECT count(*) FROM "Slots") || ',' ||
 (SELECT count(*) FROM "Specialties") || ',' ||
 (SELECT count(*) FROM "ConsultationTypes") || ',' ||
 (SELECT count(*) FROM "IdentifierTypes") || ',' ||
 (SELECT count(*) FROM "Regions") || ',' ||
 (SELECT count(*) FROM "Communes");
'@
        $result = $sql | docker compose -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot -t -A
        if ($LASTEXITCODE -ne 0) { throw "Falló la consulta de conteo." }
        return ($result | Out-String).Trim()
    }
    Wait-Api
    $before = Read-Counts
    Write-Host "Conteos iniciales: $before"
    $expected = '153,40,396,132,0,76,2,7,16,346'
    if ($before -ne $expected) { throw "Conteos distintos del conjunto inicial esperado ($expected). No se modificará ni borrará la base." }
    docker compose -f backend/compose.yml restart api
    if ($LASTEXITCODE -ne 0) { throw "Falló reinicio de API." }
    Wait-Api
    $after = Read-Counts
    Write-Host "Conteos tras reinicio: $after"
    if ($after -ne $before) { throw "El seed no conservó los conteos." }
    docker compose -f backend/compose.yml logs --tail 30 api
    Write-Host 'PASS: migración, seed inicial e idempotencia de conteos.' -ForegroundColor Green
} finally {
    Pop-Location
}
