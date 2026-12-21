$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$base = 'http://127.0.0.1:5081'
$oldPort = $env:MEDISLOT_API_PORT
$env:MEDISLOT_API_PORT = '5081'
$suffix = [guid]::NewGuid().ToString('N').Substring(0,8)
$project = $null
function Check($condition,[string]$message) {
    if (-not $condition) { throw "FAIL: $message" }
    Write-Host "PASS: $message" -ForegroundColor Green
}
function Read-Api([string]$path) { Invoke-RestMethod -Uri "$base$path" -TimeoutSec 15 }
function Post-Api([string]$path,$body,[string]$key = ([guid]::NewGuid().ToString('N'))) {
    Invoke-RestMethod -Method Post -Uri "$base$path" -Headers @{'X-Usuario-Id'='SEC-DEMO-01';'Idempotency-Key'=$key} -ContentType 'application/json' -Body ($body | ConvertTo-Json -Compress) -TimeoutSec 15
}
function Wait-Api {
    for($i=0;$i-lt 60;$i++) {
        try { if ((Read-Api '/health').status -eq 'ok') { return } } catch {}
        Start-Sleep -Seconds 2
    }
    docker compose -p $project -f backend/compose.yml logs --tail 80 api
    throw 'La API aislada no inició.'
}
function Start-Scenario([string]$name) {
    $script:project="medislot-be02-$name-$suffix"
    docker compose -p $project -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw "Falló Compose para $project"}
    Wait-Api
}
function Stop-Scenario {
    if ($script:project) {
        # Release the isolated network; preserve named volume and built image.
        docker compose -p $script:project -f backend/compose.yml down
        $script:project=$null
    }
}
function Cita([string]$id,[string]$day) {
    (Read-Api "/api/agenda?fecha=$day&centroId=CEN-01").citas | Where-Object id -eq $id
}
Push-Location $root
try {
    Start-Scenario 'ranking'
    $r=Read-Api '/api/sistema/reloj'
    Check ($r.modoDemo -and $r.ahora -like '2026-12-16T12:00:00*') 'Reloj de referencia'
    $p=Cita 'CIT-0049' '2026-12-16'
    Check ($p.pacienteId -eq 'PAC-052' -and $p.riesgoInasistencia.riesgo -and $p.riesgoInasistencia.conteo -ge 2) 'CA5: PAC-052 tiene riesgo'
    $a=Cita 'CIT-0001' '2026-12-16'
    $httpStatus=0
    try { Post-Api '/api/citas/CIT-0001/transiciones' @{destino='no_asistio';version=$a.version} | Out-Null } catch { if($_.Exception.Response){$httpStatus=[int]$_.Exception.Response.StatusCode}else{throw} }
    Check ($httpStatus-eq 409 -and (Cita 'CIT-0001' '2026-12-16').estado -eq 'atendida') 'CA4: transición rechazada y estado intacto'
    Post-Api '/api/demo/reloj' @{ahora='2026-12-17T09:00:00-03:00'} | Out-Null
    $a=Cita 'CIT-0068' '2026-12-17'
    $key=[guid]::NewGuid().ToString('N')
    $res=Post-Api '/api/citas/CIT-0068/transiciones' @{destino='cancelada';version=$a.version} $key
    Check ($res.cita.estado -eq 'cancelada' -and $null -ne $res.cupoLiberado) 'R2: 60 minutos exactos libera cupo'
    $retry=Post-Api '/api/citas/CIT-0068/transiciones' @{destino='cancelada';version=$a.version} $key
    Check ($retry.cupoLiberado.id -eq $res.cupoLiberado.id) 'Idempotencia: repetición devuelve mismo cupo'
    $ranking=Read-Api "/api/cupos/$($res.cupoLiberado.id)/candidatos"
    Check ($ranking.recomendado.pacienteId -eq 'PAC-022' -and $ranking.siguientes[0].pacienteId -eq 'PAC-014' -and $ranking.siguientes[1].pacienteId -eq 'PAC-031') 'CA1: ranking previsto'
    Check (@($ranking.excluidos | Where-Object {$_.pacienteId-eq 'PAC-070' -and $_.codigoExclusion-eq 'CENTRO_DISTINTO'}).Count-eq 1) 'R4: otro centro excluido'
    $d=Cita 'CIT-0088' '2026-12-17'
    $s=Post-Api '/api/citas/CIT-0088/transiciones' @{destino='cancelada';version=$d.version}
    $dr=Read-Api "/api/cupos/$($s.cupoLiberado.id)/candidatos"
    Check ($dr.recomendado.pacienteId-eq 'PAC-061' -and @($dr.excluidos | Where-Object {$_.pacienteId-eq 'PAC-060' -and $_.codigoExclusion-eq 'CONFLICTO_HORARIO'}).Count-eq 1) 'R4: Dermatología, conflicto PAC-060'
    Stop-Scenario
    Start-Scenario 'late'
    Post-Api '/api/demo/reloj' @{ahora='2026-12-17T09:30:00-03:00'} | Out-Null
    $a=Cita 'CIT-0068' '2026-12-17'
    $late=Post-Api '/api/citas/CIT-0068/transiciones' @{destino='cancelada';version=$a.version}
    Check ($late.cita.estado-eq 'cancelada' -and $null-eq $late.cupoLiberado -and $late.motivoNoLiberacion) 'CA3: cancelación 30 minutos antes no libera cupo'
    Write-Host 'PASS: BE-02 (CA1, CA3, CA4, CA5 y casos adicionales).' -ForegroundColor Green
} finally {
    Stop-Scenario
    $env:MEDISLOT_API_PORT=$oldPort
    Pop-Location
}
