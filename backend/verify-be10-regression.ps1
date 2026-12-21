param([switch]$IncludeVisit,[switch]$IncludeRateLimit)
$ErrorActionPreference='Stop'
$oldMode=$env:MEDISLOT_AUTH_MODE;$oldPassword=$env:MEDISLOT_DEMO_PASSWORD;$oldDb=$env:MEDISLOT_DB_NAME;$oldReset=$env:MEDISLOT_ALLOW_DEMO_RESET
# The original challenge verification deliberately exercises the legacy local-only API.
# The extended BE-07/08/09 check switches to clinical authentication inside its isolated instance.
$env:MEDISLOT_AUTH_MODE='legacy';$env:MEDISLOT_DEMO_PASSWORD=$null;$env:MEDISLOT_DB_NAME='medislot';$env:MEDISLOT_ALLOW_DEMO_RESET='false'
try {
    docker version --format '{{.Server.Version}}'
    if($LASTEXITCODE-ne 0){throw 'Docker engine unavailable.'}
    Write-Host '=== BE-02: CA1, CA3, CA4, CA5 + ranking ===' -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot 'verify-be02.ps1')
    Write-Host '=== BE-03: CA2, offer history, concurrency, atomicity ===' -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot 'verify-be03.ps1')
    Write-Host '=== BE-04: KPI, reminders and demo reset (isolated 5089) ===' -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot 'verify-be04.ps1') -ApiPort 5089
    Write-Host '=== BE-05: ProblemDetails and report contract ===' -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot 'verify-be05.ps1')
    Write-Host '=== BE-06: baseline counts and deterministic administrative profiles ===' -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot 'verify-be06-profiles.ps1')
    Write-Host '=== BE-07/08/09: authenticated clinical workflows and privacy ===' -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot 'verify-be07-auth.ps1') -IncludeClinical -IncludeVisit:$IncludeVisit -IncludeRateLimit:$IncludeRateLimit
    Write-Host 'PASS: BE-10 complete backend regression; CA1-CA5, concurrency, accounting and authenticated clinical workflow.' -ForegroundColor Green
}finally{
    $env:MEDISLOT_AUTH_MODE=$oldMode;$env:MEDISLOT_DEMO_PASSWORD=$oldPassword;$env:MEDISLOT_DB_NAME=$oldDb;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset
}
