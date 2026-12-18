$ErrorActionPreference = 'Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$oldPort=$env:MEDISLOT_API_PORT;$oldDb=$env:MEDISLOT_DB_NAME;$oldReset=$env:MEDISLOT_ALLOW_DEMO_RESET;$oldMode=$env:MEDISLOT_AUTH_MODE
$env:MEDISLOT_API_PORT='5083'
$env:MEDISLOT_DB_NAME='medislot_demo'
$env:MEDISLOT_ALLOW_DEMO_RESET='true'
$env:MEDISLOT_AUTH_MODE='legacy'
Push-Location $root
try{
    docker compose -p medislot-demo -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw 'Demo Compose failed.'}
    $ready=$false
    for($i=0;$i-lt 60;$i++){
        try {if((Invoke-RestMethod -Uri 'http://127.0.0.1:5083/health' -TimeoutSec 3).status-eq 'ok'){$ready=$true;break}} catch {}
        Start-Sleep -Seconds 2
    }
    if(-not $ready){docker compose -p medislot-demo -f backend/compose.yml logs --tail 100 api;throw 'Demo API not ready.'}
    $clock=Invoke-RestMethod -Uri 'http://127.0.0.1:5083/api/sistema/reloj'
    Write-Host 'PASS: MediSlot isolated demo ready.' -ForegroundColor Green
    Write-Host "API: http://127.0.0.1:5083"
    Write-Host "Clock: $($clock.ahora)"
    Write-Host 'Database: medislot_demo (project medislot-demo).'
    Write-Host 'Frontend command: $env:MEDISLOT_API_URL="http://127.0.0.1:5083"; npm run start:api'
} finally{
    $env:MEDISLOT_API_PORT=$oldPort;$env:MEDISLOT_DB_NAME=$oldDb;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset;$env:MEDISLOT_AUTH_MODE=$oldMode
    Pop-Location
}
