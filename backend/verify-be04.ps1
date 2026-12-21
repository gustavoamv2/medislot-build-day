param([int]$ApiPort=5083)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$oldPort=$env:MEDISLOT_API_PORT;$oldReset=$env:MEDISLOT_ALLOW_DEMO_RESET;$oldDb=$env:MEDISLOT_DB_NAME
$env:MEDISLOT_API_PORT=[string]$ApiPort;$env:MEDISLOT_ALLOW_DEMO_RESET='true';$env:MEDISLOT_DB_NAME='medislot_demo'
$base="http://127.0.0.1:$ApiPort"
$project="medislot-be04-$([guid]::NewGuid().ToString('N').Substring(0,8))"
function Check($condition,[string]$message){if(-not $condition){throw "FAIL: $message"};Write-Host "PASS: $message" -ForegroundColor Green}
function Get-Api([string]$path){Invoke-RestMethod -Uri "$base$path" -TimeoutSec 20}
function Post-Api([string]$path,$body,[string]$key=([guid]::NewGuid().ToString('N'))){
    $params=@{Method='Post';Uri="$base$path";Headers=@{'X-Usuario-Id'='SEC-DEMO-01';'Idempotency-Key'=$key};TimeoutSec=40}
    if($null-ne $body){$params.ContentType='application/json';$params.Body=($body|ConvertTo-Json -Compress)}
    Invoke-RestMethod @params
}
function Wait-Api{for($i=0;$i-lt 60;$i++){try{if((Get-Api '/health').status-eq 'ok'){return}}catch{};Start-Sleep -Seconds 2};docker compose -p $project -f backend/compose.yml logs --tail 80 api;throw 'API no disponible'}
function Cita([string]$id,[string]$day){(Get-Api "/api/agenda?fecha=$day&centroId=CEN-01").citas|Where-Object id -eq $id}
Push-Location $root
try{
    docker compose -p $project -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw 'Falló Compose'}
    Wait-Api
    $report='/api/reportes/cupos?desde=2026-12-16&hasta=2026-12-18&centroId=CEN-01'
    $r=Get-Api $report
    Check ($r.liberados-eq 0 -and $r.recuperados-eq 0 -and $null-eq $r.tasaRecuperacion -and $r.cancelacionesTardias-eq 0 -and $r.inasistencias-eq 9) 'Dashboard inicial: sin cupos e inasistencias reales'
    $sc=Get-Api '/api/demo/escenarios'
    Check (@($sc).Count-ge 6) 'Escenarios demo disponibles'
    $rs=Get-Api '/api/recordatorios?fecha=2026-12-16&centroId=CEN-01'
    Check (@($rs|Where-Object {$_.citaId-eq 'CIT-0049' -and $_.estado-eq 'pendiente'}).Count-eq 1) 'Recordatorio de riesgo PAC-052'
    $pk=[guid]::NewGuid().ToString('N')
    $registered=Post-Api '/api/recordatorios/CIT-0049' @{resultado='contesto'} $pk
    $repeat=Post-Api '/api/recordatorios/CIT-0049' @{resultado='contesto'} $pk
    Check ($registered.estado-eq 'realizado' -and $repeat.registradoEn-eq $registered.registradoEn) 'Recordatorio registrado e idempotente'
    $late=Post-Api '/api/demo/escenarios/CA3' $null
    Check ($late.casoId-eq 'CA3' -and $late.reloj.ahora-like '2026-12-17T09:30:00*') 'Demo CA3 prepara reloj y conjunto aislado'
    $a=Cita 'CIT-0068' '2026-12-17'
    $t=Post-Api '/api/citas/CIT-0068/transiciones' @{destino='cancelada';version=$a.version}
    Check ($t.cita.estado-eq 'cancelada' -and $null-eq $t.cupoLiberado -and (Get-Api $report).cancelacionesTardias-eq 1) 'Dashboard: cancelación tardía real'
    $rank=Post-Api '/api/demo/escenarios/CA2' $null
    Check ($rank.casoId-eq 'CA2' -and (Cita 'CIT-0068' '2026-12-17').estado-eq 'confirmada') 'Escenario restaurado sin resultados prefabricados'
    $a=Cita 'CIT-0068' '2026-12-17'
    $t=Post-Api '/api/citas/CIT-0068/transiciones' @{destino='cancelada';version=$a.version}
    $slot=$t.cupoLiberado.id
    $o=Post-Api "/api/cupos/$slot/ofertas" @{pacienteId='PAC-022'}
    $reject=Post-Api "/api/ofertas/$($o.id)/respuesta" @{respuesta='rechazo'}
    Post-Api "/api/ofertas/$($reject.siguienteOferta.id)/respuesta" @{respuesta='acepto'}|Out-Null
    $k=Get-Api $report
    Check ($k.liberados-eq 1 -and $k.recuperados-eq 1 -and $k.tasaRecuperacion-eq 100 -and $k.horasRecuperadas-eq 0.5 -and $k.ofertasPromedioPorRecuperacion-eq 2 -and $k.cancelacionesTardias-eq 0) 'Dashboard reconciliado con recuperación real'
    $key=[guid]::NewGuid().ToString('N')
    Post-Api '/api/demo/reiniciar' $null $key|Out-Null
    $r=Get-Api $report
    Check ($r.liberados-eq 0 -and $r.recuperados-eq 0 -and $null-eq $r.tasaRecuperacion -and (Cita 'CIT-0068' '2026-12-17').estado-eq 'confirmada') 'Reinicio restaura conjunto de demo'
    Write-Host 'PASS: BE-04, KPI, recordatorios y escenarios aislados.' -ForegroundColor Green
}finally{
    docker compose -p $project -f backend/compose.yml down
    $env:MEDISLOT_API_PORT=$oldPort;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset;$env:MEDISLOT_DB_NAME=$oldDb
    Pop-Location
}
