param([string]$PreviousImage='medislot-be07-10e6a693-api:latest',[string]$ValidatedImage='medislot-be07-63e32db4-api:latest',[string]$OpenApiCli)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if(!$OpenApiCli){$OpenApiCli=Join-Path (Split-Path $root -Parent) 'medislot-claude/frontend/node_modules/openapi-typescript/bin/cli.js'}
if(!(Test-Path -LiteralPath $OpenApiCli -PathType Leaf)){throw 'OpenAPI generator missing. Supply -OpenApiCli using the existing Claude frontend dependency; do not install or change frontend from this script.'}
$contract=Join-Path $PSScriptRoot 'openapi-v1.6.proposed.json'
$output=Join-Path ([IO.Path]::GetTempPath()) ("medislot-be21-$([guid]::NewGuid().ToString('N')).d.ts")
try{
    $raw=Get-Content -LiteralPath $contract -Raw;$api=$raw|ConvertFrom-Json
    if($api.info.version-ne '1.6.0' -or $api.openapi-ne '3.1.0'){throw 'Unexpected contract version.'}
    $refs=[regex]::Matches($raw,'"\$ref"\s*:\s*"#/components/schemas/([^"\s]+)"')
    foreach($ref in $refs){if(!$api.components.schemas.PSObject.Properties[$ref.Groups[1].Value]){throw "Unresolved schema: $($ref.Groups[1].Value)"}}
    foreach($route in '/api/citas/buscar','/api/notificaciones','/api/notificaciones/resumen','/api/notificaciones/{id}/leer','/api/agenda','/api/catalogos','/api/citas/{id}/atencion'){
        if(!$api.paths.PSObject.Properties[$route]){throw "Missing contract route $route"}
    }
    node $OpenApiCli $contract --output $output
    if($LASTEXITCODE-ne 0 -or !(Test-Path -LiteralPath $output)){throw 'OpenAPI TypeScript generator failed.'}
    Write-Host "PASS: BE-21 proposed OpenAPI 1.6, $($refs.Count) resolved schema references and real frontend type generation." -ForegroundColor Green
}finally{if(Test-Path -LiteralPath $output){Remove-Item -LiteralPath $output}}
docker version --format '{{.Server.Version}}'
if($LASTEXITCODE-ne 0){throw 'Docker engine unavailable.'}
foreach($image in $PreviousImage,$ValidatedImage){docker image inspect $image --format '{{.Id}}'|Out-Null;if($LASTEXITCODE-ne 0){throw "Required locally validated image missing: $image"}}
Write-Host '=== Full historical and new backend regression ===' -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'verify-be10-regression.ps1') -IncludeVisit -IncludeRateLimit
Write-Host '=== Forward migration on isolated PostgreSQL volume ===' -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'verify-be21-upgrade.ps1') -PreviousImage $PreviousImage -ValidatedImage $ValidatedImage
Write-Host '=== Local hosted-mode PostgreSQL TLS smoke ===' -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'verify-be21-hosted-tls.ps1') -ValidatedImage $ValidatedImage
Write-Host 'PASS: BE-21 local backend release gates: regression, security, migration, contract and hosted-mode database TLS.' -ForegroundColor Green
Write-Host 'Not a Render deployment: frontend integrated build, actual HTTPS hosted smoke, shared contract approval and release authorization remain separate.'
