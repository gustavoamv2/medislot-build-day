$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$oldPort=$env:MEDISLOT_API_PORT;$oldReset=$env:MEDISLOT_ALLOW_DEMO_RESET;$oldDb=$env:MEDISLOT_DB_NAME;$oldMode=$env:MEDISLOT_AUTH_MODE
if([string]::IsNullOrWhiteSpace($env:MEDISLOT_DEMO_PASSWORD) -or $env:MEDISLOT_DEMO_PASSWORD.Length -lt 12){throw 'Set MEDISLOT_DEMO_PASSWORD to a demo-only password of at least 12 characters.'}
$env:MEDISLOT_API_PORT='5088';$env:MEDISLOT_ALLOW_DEMO_RESET='true';$env:MEDISLOT_DB_NAME='medislot_demo';$env:MEDISLOT_AUTH_MODE='clinical'
Push-Location $root
try{
    docker compose -p medislot-clinical -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw 'Clinical Compose failed.'}
    for($i=0;$i-lt 60;$i++){
        try{if((Invoke-RestMethod -Uri 'http://127.0.0.1:5088/health' -TimeoutSec 2).status-eq 'ok'){
            Write-Host 'PASS: Clinical API http://127.0.0.1:5088; users secretaria.demo, secretaria2.demo, medico.demo, jefatura.demo.' -ForegroundColor Green
            return
        }}catch{}
        Start-Sleep -Seconds 2
    }
    docker compose -p medislot-clinical -f backend/compose.yml logs --tail 80 api
    throw 'Clinical API unavailable.'
}finally{
    $env:MEDISLOT_API_PORT=$oldPort;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset;$env:MEDISLOT_DB_NAME=$oldDb;$env:MEDISLOT_AUTH_MODE=$oldMode
    Pop-Location
}
