$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$oldPort = $env:MEDISLOT_API_PORT
$oldMode = $env:MEDISLOT_AUTH_MODE
$oldDatabase = $env:MEDISLOT_DB_NAME
$oldReset = $env:MEDISLOT_ALLOW_DEMO_RESET
$env:MEDISLOT_API_PORT = '5082'
$env:MEDISLOT_AUTH_MODE = 'legacy'
$env:MEDISLOT_DB_NAME = 'medislot'
$env:MEDISLOT_ALLOW_DEMO_RESET = 'false'
$base = 'http://127.0.0.1:5082'
$project = "medislot-be03-$([guid]::NewGuid().ToString('N').Substring(0,8))"
function Check($condition,[string]$message) {
    if(-not $condition){throw "FAIL: $message"}
    Write-Host "PASS: $message" -ForegroundColor Green
}
function Get-Api([string]$path) { Invoke-RestMethod -Uri "$base$path" -TimeoutSec 15 }
function Post-Api([string]$path,$body,[string]$key=([guid]::NewGuid().ToString('N')),[string]$actor='SEC-DEMO-01') {
    Invoke-RestMethod -Method Post -Uri "$base$path" -Headers @{'X-Usuario-Id'=$actor;'Idempotency-Key'=$key} -ContentType 'application/json' -Body ($body|ConvertTo-Json -Compress) -TimeoutSec 15
}
function Wait-Api {
    for($i=0;$i-lt 60;$i++){try {if((Get-Api '/health').status-eq 'ok'){return}} catch {};Start-Sleep -Seconds 2}
    docker compose -p $project -f backend/compose.yml logs --tail 100 api
    throw "API no disponible."
}
function Read-Cita([string]$id) {(Get-Api '/api/agenda?fecha=2026-12-17&centroId=CEN-01').citas | Where-Object id -eq $id}
function Reject-Status([string]$path,$body) {
    try { Post-Api $path $body | Out-Null; return 200 } catch {if($_.Exception.Response){return [int]$_.Exception.Response.StatusCode};throw}
}
Push-Location $root
try {
    docker compose -p $project -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw 'Falló Compose.'}
    Wait-Api
    # R6 is also enforced when a different patient attempts to reserve an occupied box.
    # Exercise the actual PostgreSQL constraint in this isolated Compose database;
    # the nested exception block rolls back the attempted row and checks the exact constraint.
    $r6Sql=@'
DO $r6$
DECLARE constraint_hit text; inserted_rows integer;
BEGIN
  BEGIN
    INSERT INTO "Appointments" ("Id","PatientId","CenterId","ProfessionalId","BoxId","SpecialtyCode","SpecialtySourceLabel","ConsultationTypeCode","IdentifierTypeCode","StartUtc","EndUtc","State","Version")
    SELECT 'CIT-R6-TEST', p."Id", a."CenterId", a."ProfessionalId", a."BoxId", a."SpecialtyCode", a."SpecialtySourceLabel",
      a."ConsultationTypeCode", a."IdentifierTypeCode", a."StartUtc", a."EndUtc", 'agendada', 1
    FROM "Appointments" a CROSS JOIN LATERAL (
      SELECT p."Id" FROM "Patients" p WHERE p."Id"<>a."PatientId" AND NOT EXISTS (
        SELECT 1 FROM "Appointments" b WHERE b."PatientId"=p."Id" AND b."State" NOT IN ('cancelada','no_asistio')
          AND b."StartUtc"<a."EndUtc" AND a."StartUtc"<b."EndUtc"
      ) ORDER BY p."Id" LIMIT 1
    ) p WHERE a."Id"='CIT-0068' AND a."State" NOT IN ('cancelada','no_asistio');
    GET DIAGNOSTICS inserted_rows = ROW_COUNT;
    RAISE EXCEPTION 'R6 did not reject overlap (rows inserted: %)', inserted_rows;
  EXCEPTION WHEN exclusion_violation THEN
    GET STACKED DIAGNOSTICS constraint_hit = CONSTRAINT_NAME;
    IF constraint_hit IS DISTINCT FROM 'no_box_overlap' THEN RAISE EXCEPTION 'Unexpected constraint: %', constraint_hit; END IF;
  END;
  IF EXISTS (SELECT 1 FROM "Appointments" WHERE "Id"='CIT-R6-TEST') THEN RAISE EXCEPTION 'R6 test left a row'; END IF;
END;
$r6$;
'@
    $r6Sql|docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot
    Check ($LASTEXITCODE-eq 0) 'R6: PostgreSQL rejects different patient in occupied box (no_box_overlap), no row persists'
    Post-Api '/api/demo/reloj' @{ahora='2026-12-17T09:00:00-03:00'}|Out-Null
    $a=Read-Cita 'CIT-0068'
    $s=Post-Api '/api/citas/CIT-0068/transiciones' @{destino='cancelada';version=$a.version}
    $slotId=$s.cupoLiberado.id
    Check ((Reject-Status "/api/cupos/$slotId/ofertas" @{pacienteId='PAC-014'})-eq 409) 'No se permite saltar el primer candidato'
    $o=Post-Api "/api/cupos/$slotId/ofertas" @{pacienteId='PAC-022'}
    Check ($o.pacienteId-eq 'PAC-022' -and $null-eq $o.respuesta) 'Oferta inicial registrada'
    Check ((Reject-Status "/api/cupos/$slotId/ofertas" @{pacienteId='PAC-022'})-eq 409) 'Una sola oferta pendiente'
    $rejectKey=[guid]::NewGuid().ToString('N')
    $response=Post-Api "/api/ofertas/$($o.id)/respuesta" @{respuesta='rechazo'} $rejectKey
    Check ($response.oferta.respuesta-eq 'rechazo' -and $response.siguienteOferta.pacienteId-eq 'PAC-014' -and $null-eq $response.citaCreada) 'CA2: rechazo avanza PAC-014'
    # Windows PowerShell 5 may emit a JSON array as one pipeline object.
    # Assign first, then normalize the actual response array (not the pipeline envelope).
    $histResponse=Get-Api "/api/cupos/$slotId/ofertas"
    $hist=@($histResponse)
    Write-Host "Historial CA2: $($hist | ConvertTo-Json -Compress -Depth 5)"
    Check ($hist.Count-eq 2 -and @($hist|Where-Object {$_.pacienteId-eq 'PAC-022' -and $_.respuesta-eq 'rechazo'}).Count-eq 1 -and @($hist|Where-Object {$_.pacienteId-eq 'PAC-014' -and $null-eq $_.respuesta}).Count-eq 1) 'CA2: dos ofertas y respuesta registrada'
    $retry=Post-Api "/api/ofertas/$($o.id)/respuesta" @{respuesta='rechazo'} $rejectKey
    $retryHistory=Get-Api "/api/cupos/$slotId/ofertas"
    Check ($retry.siguienteOferta.id-eq $response.siguienteOferta.id -and @($retryHistory).Count-eq 2) 'Reintento de rechazo no crea otra oferta'

    # Two independent HTTP clients/actors race for the same pending offer.
    Add-Type -AssemblyName System.Net.Http
    $acceptId=$response.siguienteOferta.id
    $c1=New-Object System.Net.Http.HttpClient
    $c2=New-Object System.Net.Http.HttpClient
    $acceptKey1=[guid]::NewGuid().ToString('N');$acceptKey2=[guid]::NewGuid().ToString('N')
    try {
        $c1.DefaultRequestHeaders.Add('X-Usuario-Id','SEC-DEMO-01');$c1.DefaultRequestHeaders.Add('Idempotency-Key',$acceptKey1)
        $c2.DefaultRequestHeaders.Add('X-Usuario-Id','SEC-DEMO-02');$c2.DefaultRequestHeaders.Add('Idempotency-Key',$acceptKey2)
        $b1=[System.Net.Http.StringContent]::new('{"respuesta":"acepto"}',[Text.Encoding]::UTF8,'application/json')
        $b2=[System.Net.Http.StringContent]::new('{"respuesta":"acepto"}',[Text.Encoding]::UTF8,'application/json')
        $t1=$c1.PostAsync("$base/api/ofertas/$acceptId/respuesta",$b1)
        $t2=$c2.PostAsync("$base/api/ofertas/$acceptId/respuesta",$b2)
        [System.Threading.Tasks.Task]::WaitAll([System.Threading.Tasks.Task[]]@($t1,$t2))
        $status=@([int]$t1.Result.StatusCode,[int]$t2.Result.StatusCode)|Sort-Object
        Check (($status -join ',')-eq '200,409') "Concurrencia: exactamente HTTP 200 y 409 ($($status -join ','))"
        if([int]$t1.Result.StatusCode-eq 200){$winner=$t1.Result;$winnerActor='SEC-DEMO-01';$winnerKey=$acceptKey1}
        else{$winner=$t2.Result;$winnerActor='SEC-DEMO-02';$winnerKey=$acceptKey2}
        $accepted=$winner.Content.ReadAsStringAsync().Result|ConvertFrom-Json
        Check ($accepted.cupo.estadoGestion-eq 'recuperado' -and $accepted.citaCreada.pacienteId-eq 'PAC-014' -and $accepted.citaCreada.estado-eq 'agendada') 'Aceptación crea cita y recupera cupo'
        $replay=Post-Api "/api/ofertas/$acceptId/respuesta" @{respuesta='acepto'} $winnerKey $winnerActor
        Check ($replay.citaCreada.id-eq $accepted.citaCreada.id) 'Reintento de aceptación idempotente'
    } finally {$c1.Dispose();$c2.Dispose()}
    $new=Read-Cita 'CIT-R-CIT-0068';$old=Read-Cita 'CIT-0068'
    Check ($new.pacienteId-eq 'PAC-014' -and $new.boxId-eq $old.boxId -and $new.inicio-eq $old.inicio -and $old.estado-eq 'cancelada') 'Cita original y reemplazo mantienen trazabilidad'
    $acceptHistory=Get-Api "/api/cupos/$slotId/ofertas"
    $h=@($acceptHistory)
    Check ($h.Count-eq 2 -and @($h|Where-Object respuesta -eq 'acepto').Count-eq 1) 'Historial conserva una aceptación'
    # Query persisted effects, not just HTTP responses.
    $sql=@'
SELECT (SELECT count(*) FROM "Appointments" WHERE "Id"='CIT-R-CIT-0068') || ',' ||
 (SELECT count(*) FROM "OfferEvents" WHERE "Kind"='acepto') || ',' ||
 (SELECT count(*) FROM "WaitEntries" WHERE "PatientId"='PAC-014' AND "CenterId"='CEN-01' AND "SpecialtyCode"='3' AND NOT "Active");
'@
    $counts=($sql|docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot -t -A|Out-String).Trim()
    if($LASTEXITCODE-ne 0){throw "Falló validación SQL"}
    Check ($counts-eq '1,1,1') 'Persistencia: exactamente una cita, un evento y una espera cerrada'
    Write-Host 'PASS: BE-03, CA2, concurrencia, auditoría e idempotencia.' -ForegroundColor Green
} finally {
    docker compose -p $project -f backend/compose.yml down
    $env:MEDISLOT_API_PORT=$oldPort
    $env:MEDISLOT_AUTH_MODE=$oldMode
    $env:MEDISLOT_DB_NAME=$oldDatabase
    $env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset
    Pop-Location
}
