param([string]$PreviousImage='medislot-be07-10e6a693-api:latest',[string]$ValidatedImage='medislot-be07-63e32db4-api:latest')
$ErrorActionPreference='Stop'
$compose=(Resolve-Path (Join-Path $PSScriptRoot 'compose.yml')).Path
$project="medislot-be21-upgrade-$([guid]::NewGuid().ToString('N').Substring(0,8))"
$base='http://127.0.0.1:5091'
$override=Join-Path ([IO.Path]::GetTempPath()) ("$project.yml")
$vars=@('MEDISLOT_API_PORT','MEDISLOT_DB_NAME','MEDISLOT_AUTH_MODE','MEDISLOT_ALLOW_DEMO_RESET','MEDISLOT_DEMO_PASSWORD','MEDISLOT_BE21_IMAGE')
$saved=@{};foreach($v in $vars){$saved[$v]=[Environment]::GetEnvironmentVariable($v,'Process')}
$created=$false
function Check($condition,[string]$message){if(!$condition){throw "FAIL: $message"};Write-Host "PASS: $message" -ForegroundColor Green}
function RunCompose([string[]]$argsList){docker compose -p $project -f $compose -f $override @argsList;if($LASTEXITCODE-ne 0){throw "Compose failed: $($argsList[0])"}}
function Wait-Api{for($i=0;$i-lt 70;$i++){try{if((Invoke-RestMethod -Uri "$base/health" -TimeoutSec 2).status-eq 'ok'){return}}catch{};Start-Sleep 2};RunCompose @('logs','--tail','80','api');throw 'Upgrade smoke API unavailable.'}
function Request([string]$method,[string]$path,$session,$body=$null){
    $h=@{'X-MediSlot-CSRF'='1';'Idempotency-Key'=[guid]::NewGuid().ToString('N')}
    $p=@{Method=$method;Uri="$base$path";Headers=$h;WebSession=$session;TimeoutSec=30;UseBasicParsing=$true}
    if($null-ne $body){$p.ContentType='application/json';$p.Body=$body|ConvertTo-Json -Compress}
    Invoke-RestMethod @p
}
function Query([string]$sql){$r=$sql|docker compose -p $project -f $compose -f $override exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A;if($LASTEXITCODE-ne 0){throw 'SQL failed.'};($r|Out-String).Trim()}
try{
    # Prior and candidate images must already exist locally. No pulls, no reuse of integration DB.
    foreach($image in $PreviousImage,$ValidatedImage){docker image inspect $image --format '{{.Id}}'|Out-Null;if($LASTEXITCODE-ne 0){throw "Missing locally validated image $image"}}
    $env:MEDISLOT_API_PORT='5091';$env:MEDISLOT_DB_NAME='medislot_demo';$env:MEDISLOT_AUTH_MODE='clinical';$env:MEDISLOT_ALLOW_DEMO_RESET='false';$env:MEDISLOT_DEMO_PASSWORD=[guid]::NewGuid().ToString('N')
    $env:MEDISLOT_BE21_IMAGE=$PreviousImage
    [IO.File]::WriteAllText($override,(@('services:','  api:','    image: ${MEDISLOT_BE21_IMAGE:?Missing validated image}') -join [Environment]::NewLine),[Text.UTF8Encoding]::new($false));$created=$true
    RunCompose @('up','-d','--no-build','--pull','never')
    Wait-Api
    $db=(RunCompose @('ps','-q','db')|Out-String).Trim()
    $digestSql='SELECT "Digest" FROM "SeedReceipts" WHERE "Id"=''P1-initial-v1'';'
    $digest=Query $digestSql
    Check ($db -and $digest-match '^[A-Fa-f0-9]+$') 'BE-18 starts with original seed receipt in isolated database'
    $sec=New-Object Microsoft.PowerShell.Commands.WebRequestSession;$med=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $login=Request Post '/api/auth/login' $sec @{usuario='secretaria.demo';contrasena=$env:MEDISLOT_DEMO_PASSWORD}
    Check ($login.centros.Count-eq 1) 'Previous image has single-center secretary'
    $doctor=Request Post '/api/auth/login' $med @{usuario='medico.felipe.vidal';contrasena=$env:MEDISLOT_DEMO_PASSWORD}
    Check ($doctor.profesionalId-eq 'PROF-01') 'Previous physician session authenticates'
    $cancel=Request Post '/api/citas/CIT-0068/transiciones' $sec @{destino='cancelada';version=1}
    $slotId=$cancel.cupoLiberado.id
    $ranking=Request Get "/api/cupos/$slotId/candidatos" $sec
    Check ($slotId -and $ranking.recomendado.centroId-eq 'CEN-01') 'Prior operational cancellation creates a real slot'
    $offer=Request Post "/api/cupos/$slotId/ofertas" $sec @{pacienteId=$ranking.recomendado.pacienteId}
    $accept=Request Post "/api/ofertas/$($offer.id)/respuesta" $sec @{respuesta='acepto'}
    $recovered=$accept.citaCreada.id
    Check ($recovered -and $accept.citaCreada.origen.creadaPor.usuarioId-eq 'SEC-DEMO-01') 'Prior image persists recovery and creator'
    $list=Request Get '/api/notificaciones' $med
    $notice=$list.notificaciones|Where-Object citaId -eq $recovered|Select-Object -First 1
    $read=Request Patch "/api/notificaciones/$($notice.id)/leer" $med
    Check ($list.total-eq 2 -and $read.leida -and $read.leidaEn) 'Prior image persists read notification'
    $env:MEDISLOT_BE21_IMAGE=$ValidatedImage
    RunCompose @('up','-d','--no-deps','--no-build','--pull','never','--force-recreate','api')
    Wait-Api
    Check (((RunCompose @('ps','-q','db')|Out-String).Trim())-eq $db -and (Query $digestSql)-eq $digest) 'Upgrade leaves same PostgreSQL container and original source digest'
    $migration=Query 'SELECT count(*) FROM "__EFMigrationsHistory" WHERE "MigrationId"=''202612210004_SecretaryCenterGrantSchema'';'
    Check ($migration-eq '1') 'Forward BE-19 authorization migration applied once'
    $me=Request Get '/api/auth/me' $sec
    Check ($me.usuarioId-eq $login.usuarioId -and (@($me.centros.id)-join ',')-eq 'CEN-01,CEN-02') 'Existing secretary session receives new center grant after migration'
    $meDoctor=Request Get '/api/auth/me' $med
    Check ($meDoctor.usuarioId-eq $doctor.usuarioId -and $meDoctor.profesionalId-eq $doctor.profesionalId) 'Existing named physician session unchanged'
    $search=Request Get '/api/citas/buscar?q=pac&centroId=CEN-01&tamanoPagina=1' $sec
    $second=Request Get '/api/citas/buscar?q=pac&centroId=CEN-02&tamanoPagina=100' $sec
    Check ($search.total-eq 154 -and $second.total-eq 12) 'Upgrade preserves original plus recovery and inserts second-center fixtures exactly once'
    $agenda=Request Get '/api/agenda?fecha=2026-12-17&centroId=CEN-01' $sec
    $row=$agenda.citas|Where-Object id -eq $recovered
    Check ($row.estado-eq 'agendada' -and $row.historialEstados.Count-eq 1 -and $row.origen.creadaPor.rol-eq 'secretaria' -and $row.origen.creadaPor.usuarioId-eq 'SEC-DEMO-01') 'BE-20 resolves historical recovery from pre-upgrade persisted event'
    $after=Request Get '/api/notificaciones' $med
    $same=$after.notificaciones|Where-Object id -eq $notice.id
    Check ($after.total-eq $list.total -and $same.leida -and $same.leidaEn-eq $read.leidaEn) 'Upgrade preserves notification and original read timestamp'
    RunCompose @('restart','api');Wait-Api
    Check ((Request Get '/api/citas/buscar?q=pac&centroId=CEN-02&tamanoPagina=1' $sec).total-eq 12) 'Restart does not duplicate second-center fixtures'
    Write-Host 'PASS: BE-21 forward migration of existing BE-18 database, sessions and operational history.' -ForegroundColor Green
}finally{
    if($created){docker compose -p $project -f $compose -f $override down;Remove-Item -LiteralPath $override -ErrorAction SilentlyContinue}
    foreach($v in $vars){[Environment]::SetEnvironmentVariable($v,$saved[$v],'Process')}
}
