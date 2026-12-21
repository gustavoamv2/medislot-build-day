param([switch]$IncludeClinical,[switch]$IncludeVisit,[switch]$IncludeRateLimit)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$oldPort=$env:MEDISLOT_API_PORT;$oldReset=$env:MEDISLOT_ALLOW_DEMO_RESET;$oldDb=$env:MEDISLOT_DB_NAME;$oldMode=$env:MEDISLOT_AUTH_MODE;$oldPassword=$env:MEDISLOT_DEMO_PASSWORD
$env:MEDISLOT_API_PORT='5087';$env:MEDISLOT_ALLOW_DEMO_RESET='true';$env:MEDISLOT_DB_NAME='medislot_demo';$env:MEDISLOT_AUTH_MODE='clinical'
$env:MEDISLOT_DEMO_PASSWORD=[guid]::NewGuid().ToString('N')
$base='http://127.0.0.1:5087'
$project="medislot-be07-$([guid]::NewGuid().ToString('N').Substring(0,8))"
function Check($condition,[string]$message){if(-not $condition){throw "FAIL: $message"};Write-Host "PASS: $message" -ForegroundColor Green}
function Request([string]$method,[string]$path,$session,$body=$null,[bool]$csrf=$true,[string]$actor='SEC-DEMO-02',[string]$key=([guid]::NewGuid().ToString('N'))){
    $headers=@{'Idempotency-Key'=$key;'X-Usuario-Id'=$actor}
    if($csrf){$headers['X-MediSlot-CSRF']='1'}
    $params=@{Method=$method;Uri="$base$path";Headers=$headers;WebSession=$session;TimeoutSec=30;UseBasicParsing=$true}
    if($null-ne $body){$params.ContentType='application/json';$params.Body=($body|ConvertTo-Json -Compress)}
    try{$res=Invoke-WebRequest @params; $data=$null; if($res.Content){$data=$res.Content|ConvertFrom-Json}; return [pscustomobject]@{status=[int]$res.StatusCode;body=$data}}
    catch{if($_.Exception.Response){return [pscustomobject]@{status=[int]$_.Exception.Response.StatusCode;body=$null}};throw}
}
# Invoke-WebRequest on Windows PowerShell 5.1 can discard HTTP error bodies.
# Use HttpClient for assertions that inspect the complete ProblemDetails response,
# reusing exactly the existing authenticated WebRequestSession cookie container.
Add-Type -AssemblyName System.Net.Http
function RequestProblem([string]$path,$session,$body){
    $handler=[System.Net.Http.HttpClientHandler]::new()
    $handler.CookieContainer=$session.Cookies
    $handler.UseCookies=$true
    $client=[System.Net.Http.HttpClient]::new($handler)
    $client.Timeout=[TimeSpan]::FromSeconds(30)
    $req=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Post,"$base$path")
    try{
        $req.Headers.Add('Idempotency-Key',[guid]::NewGuid().ToString('N'))
        $req.Headers.Add('X-Usuario-Id','SEC-DEMO-02')
        $req.Headers.Add('X-MediSlot-CSRF','1')
        $req.Content=[System.Net.Http.StringContent]::new(($body|ConvertTo-Json -Compress),[Text.Encoding]::UTF8,'application/json')
        $res=$client.SendAsync($req).Result
        try{
            $raw=$res.Content.ReadAsStringAsync().Result
            $data=$null
            if($raw){try{$data=$raw|ConvertFrom-Json -ErrorAction Stop}catch{}}
            [pscustomobject]@{status=[int]$res.StatusCode;type=$res.Content.Headers.ContentType.MediaType;body=$data}
        }finally{$res.Dispose()}
    }finally{$req.Dispose();$client.Dispose()}
}
function CheckFutureProblem($response,[string]$label){
    Check ($response.status-eq 409 -and $response.type-eq 'application/problem+json' -and
        $response.body.status-eq 409 -and $response.body.codigo-eq 'CITA_FECHA_FUTURA' -and $response.body.correlationId) "$label (HTTP $($response.status); code $($response.body.codigo); type $($response.type))"
}
function Login([string]$user,$session){Request 'Post' '/api/auth/login' $session @{usuario=$user;contrasena=$env:MEDISLOT_DEMO_PASSWORD}}
function Wait-Api{for($i=0;$i-lt 60;$i++){try{if((Invoke-RestMethod -Uri "$base/health" -TimeoutSec 2).status-eq 'ok'){return}}catch{};Start-Sleep -Seconds 2};docker compose -p $project -f backend/compose.yml logs --tail 80 api;throw 'API unavailable.'}
Push-Location $root
try{
    docker compose -p $project -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw 'Compose failed.'}
    Wait-Api
    $anon=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $sec=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $med=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $jef=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $agenda='/api/agenda?fecha=2026-12-16&centroId=CEN-01'
    Check ((Request Get $agenda $anon).status-eq 401) 'Anonymous request rejected despite X-Usuario-Id'
    Check ((Request Post '/api/auth/login' $anon @{usuario='secretaria.demo';contrasena='incorrecta'}).status-eq 401) 'Invalid password rejected'
    # WebRequestSession can retain headers from earlier calls. Use a fresh session to
    # exercise a genuinely absent CSRF header rather than the previous login's header.
    $noCsrf=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $csrfResult=Request Post '/api/auth/login' $noCsrf @{usuario='secretaria.demo';contrasena=$env:MEDISLOT_DEMO_PASSWORD} $false
    Check ($csrfResult.status-eq 403) "CSRF header required (HTTP $($csrfResult.status))"
    $s=Login 'secretaria.demo' $sec
    Check ($s.status-eq 200 -and $s.body.rol-eq 'secretaria' -and $s.body.usuarioId-eq 'SEC-DEMO-01') 'Secretary authenticated'
    Check ((Request Get '/api/auth/me' $sec).body.usuarioId-eq 'SEC-DEMO-01') 'Session restored from cookie'
    Check ((Request Get $agenda $sec).status-eq 200) 'Secretary agenda accessible'
    $agenda2='/api/agenda?fecha=2026-12-16&centroId=CEN-02'
    $secLimited=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $limitedLogin=Login 'secretaria2.demo' $secLimited
    Check ($limitedLogin.status-eq 200 -and @($limitedLogin.body.centros.id).Count-eq 1 -and $limitedLogin.body.centros[0].id-eq 'CEN-01') 'Restricted secretary has one authorized center'
    Check ((@($s.body.centros.id) -join ',') -eq 'CEN-01,CEN-02') 'Same secretary authorized for both centers'
    $secondDay=(Request Get $agenda2 $sec).body
    Check ($secondDay.citas.Count-eq 4 -and @($secondDay.citas|Where-Object centroId -ne 'CEN-02').Count-eq 0 -and
        @($secondDay.citas|Where-Object {$_.origen.tipo-ne 'simulada' -or $_.origen.creadaPor -or -not $_.profesional.nombreCompleto}).Count-eq 0) 'Second center has its own simulated appointments and named professionals'
    Check ((Request Get $agenda2 $secLimited).status-eq 403) 'Unauthorized center denied to restricted secretary'
    Check ((Request Get '/api/agenda?fecha=2026-12-16&centroId=CEN-99' $sec).status-eq 403) 'Unknown center cannot be selected'
    Check ((Request Get "$agenda2&centroId=CEN-01" $sec).status-eq 403) 'Ambiguous center selection denied'
    $catalog2=(Request Get '/api/catalogos?centroId=CEN-02' $sec).body
    $allCatalog=(Request Get '/api/catalogos' $sec).body
    Check ($allCatalog.centros.Count-eq 2 -and $allCatalog.profesionales.Count-eq 10 -and
        $catalog2.centros.Count-eq 1 -and $catalog2.profesionales.Count-eq 2 -and $catalog2.boxes.Count-eq 2 -and
        @($catalog2.profesionales|Where-Object centroId -ne 'CEN-02').Count-eq 0) 'Catalog enables center switching and scopes professionals and boxes'
    Check ((Request Get '/api/catalogos?centroId=CEN-02' $secLimited).status-eq 403) 'Catalog cannot cross unauthorized centers'
    $waiting2=(Request Get '/api/lista-espera?centroId=CEN-02' $sec).body
    Check ($waiting2.pacientes.Count-eq 4 -and @($waiting2.pacientes|Where-Object centroId -ne 'CEN-02').Count-eq 0) 'Second center has its own waiting list'
    Check ((Request Get '/api/lista-espera?centroId=CEN-02' $secLimited).status-eq 403) 'Waiting list cannot cross unauthorized centers'
    Check ((Request Get '/api/pacientes/PAC-901/resumen' $sec).status-eq 200 -and
        (Request Get '/api/pacientes/PAC-901/resumen?centroId=CEN-01' $sec).status-eq 403 -and
        (Request Get '/api/pacientes/PAC-901/resumen' $secLimited).status-eq 403) 'Administrative access uses authorized center or explicit selection'
    Check ((Request Get '/api/citas/buscar?q=PAC-9&centroId=CEN-02&tamanoPagina=100' $sec).body.total-eq 12) 'Multicenter secretary can search second center across days'
    Check ((Request Get '/api/citas/buscar?q=PAC-9&centroId=CEN-02' $secLimited).status-eq 403) 'Restricted secretary cannot search second center'
    $waiting=Request Get '/api/lista-espera?centroId=CEN-01' $sec
    Check ($waiting.status-eq 200 -and @($waiting.body.pacientes).Count-eq 38 -and @($waiting.body.pacientes|Where-Object centroId -ne 'CEN-01').Count-eq 0) 'Waiting list: 38 active entries scoped by center'
    $m=Login 'medico.demo' $med
    Check ($m.status-eq 200 -and $m.body.rol-eq 'medico' -and $m.body.profesionalId-eq 'PROF-01') 'Doctor authenticated'
    $a=Request Get '/api/medicos/me/agenda?fecha=2026-12-16&centroId=CEN-01' $med
    Check ($a.status-eq 200 -and @($a.body.citas).Count-gt 0 -and @($a.body.citas|Where-Object profesionalId -ne 'PROF-01').Count-eq 0) 'Doctor own agenda only'
    Check ((Request Get "$agenda&profesionalId=PROF-02" $med).status-eq 403) 'Doctor cannot query another professional'
    Check ((Request Post '/api/citas/CIT-0068/transiciones' $med @{destino='cancelada';version=1}).status-eq 403) 'Doctor cannot impersonate a secretary'
    $j=Login 'jefatura.demo' $jef
    Check ($j.status-eq 200 -and $j.body.rol-eq 'jefatura') 'Manager authenticated'
    Check ((Request Get $agenda $jef).status-eq 403) 'Manager cannot read individual agenda'
    Check ((Request Get '/api/reportes/cupos?desde=2026-12-16&hasta=2026-12-18&centroId=CEN-01' $jef).status-eq 200) 'Manager aggregate report accessible'
    # BE-17: individual demo accounts still intentionally use the same configured
    # demo-only password. Each session and professional binding is isolated.
    $namedDoctorLogins=@('medico.felipe.vidal','medico.tomas.araya','medico.javier.vega','medico.javier.vidal',
        'medico.paula.fuentes','medico.fernanda.munoz','medico.diego.araya','medico.camila.vega','medico.tomas.soto','medico.isabel.campos')
    foreach($number in 1..10){
        $prof='PROF-{0:D2}' -f $number
        $login=$namedDoctorLogins[$number-1]
        $doctorSession=New-Object Microsoft.PowerShell.Commands.WebRequestSession
        $doctor=Login $login $doctorSession
        Check ($doctor.status-eq 200 -and $doctor.body.rol-eq 'medico' -and
            $doctor.body.profesionalId-eq $prof -and $doctor.body.usuarioId-eq "MED-$prof") "Named account $login ($prof) authenticates with demo password"
        $oldLogin=if($number-eq 1){'medico.demo'}else{"medico.$($prof.ToLowerInvariant()).demo"}
        $aliasSession=New-Object Microsoft.PowerShell.Commands.WebRequestSession
        $alias=Login $oldLogin $aliasSession
        Check ($alias.status-eq 200 -and $alias.body.usuarioId-eq $doctor.body.usuarioId) "Legacy alias $prof resolves to the same account"
        $me=(Request Get '/api/auth/me' $doctorSession).body
        Check ($me.profesionalId-eq $prof -and $me.usuarioId-eq "MED-$prof") "Session $prof ignores forged actor header"
        $doctorCenter=if($number-le 8){'CEN-01'}else{'CEN-02'}
        $foreignCenter=if($number-le 8){'CEN-02'}else{'CEN-01'}
        $doctorAgenda="/api/medicos/me/agenda?fecha=2026-12-16&centroId=$doctorCenter"
        $mine=(Request Get $doctorAgenda $doctorSession).body
        Check (@($mine.citas).Count-gt 0 -and @($mine.citas|Where-Object profesionalId -ne $prof).Count-eq 0) "Agenda isolated for $prof"
        $mineSearch=(Request Get '/api/citas/buscar?q=pac&tamanoPagina=100' $doctorSession).body
        Check ($mineSearch.total-gt 0 -and @($mineSearch.citas|Where-Object {$_.profesional.profesionalId-ne $prof}).Count-eq 0) "Search isolated for $prof"
        $otherProf=if($number-eq 1){'PROF-02'}elseif($number-eq 9){'PROF-10'}elseif($number-eq 10){'PROF-09'}else{'PROF-01'}
        Check ((Request Get "$doctorAgenda&profesionalId=$otherProf" $doctorSession).status-eq 403) "Cross-professional agenda denied for $prof"
        Check ((Request Get "/api/agenda?fecha=2026-12-16&centroId=$foreignCenter" $doctorSession).status-eq 403) "Cross-center agenda denied for $prof"
        if($number-eq 9){$med2=$doctorSession}
        if($number-ne 1){
            Check ((Request Get '/api/citas/CIT-0068/atencion' $doctorSession).status-eq 403) "Foreign visit denied for $prof"
        }
    }
    $doctorSql='SELECT count(*) || '','' || count(DISTINCT "ProfessionalId") || '','' || count(DISTINCT "Login") || '','' || count(DISTINCT "PasswordHash") FROM "DemoUsers" WHERE "Role"=''medico'';'
    $doctorBindings=$doctorSql|docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
    Check ($LASTEXITCODE-eq 0 -and ($doctorBindings|Out-String).Trim()-eq '10,10,10,10') 'Ten unique named doctor identities, ten distinct salted password hashes'
    $indexSql='SELECT count(*) FROM pg_indexes WHERE indexname=''ux_demo_user_professional'' AND indexdef LIKE ''CREATE UNIQUE INDEX%'';'
    $uniqueIndex=$indexSql|docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
    Check ($LASTEXITCODE-eq 0 -and ($uniqueIndex|Out-String).Trim()-eq '1') 'Database enforces one account per professional'

    # BE-19: mutations infer the center from the stored resource, never an actor
    # header. Preserve the same session and identity across both centers.
    $c02='/api/citas/CIT-DEMO-C02-001/transiciones'
    Check ((Request Post $c02 $secLimited @{destino='cancelada';version=1} $true 'SEC-DEMO-01').status-eq 403) 'Forged multicenter actor cannot cancel second-center appointment'
    Check ((Request Post "${c02}?centroId=CEN-01" $sec @{destino='cancelada';version=1}).status-eq 403) 'Conflicting resource center denied'
    $cancel2=Request Post $c02 $sec @{destino='cancelada';version=1}
    Check ($cancel2.status-eq 200 -and $cancel2.body.cupoLiberado.centroId-eq 'CEN-02') 'Same secretary cancels a second-center appointment'
    Check ($cancel2.body.cita.historialEstados.Count-eq 1 -and $cancel2.body.cita.historialEstados[0].actor.usuarioId-eq 'SEC-DEMO-01' -and
        $cancel2.body.cita.historialEstados[0].actor.nombreCompleto-eq $s.body.nombreCompleto -and $cancel2.body.cupoLiberado.liberadoPor.rol-eq 'secretaria') 'Cancellation audit and slot attribution keep same multicenter identity'
    $slot2=$cancel2.body.cupoLiberado.id
    $rank2=(Request Get "/api/cupos/$slot2/candidatos" $sec).body
    Check ($rank2.recomendado.pacienteId-eq 'PAC-070' -and $rank2.recomendado.centroId-eq 'CEN-02' -and
        @($rank2.siguientes|Where-Object centroId -ne 'CEN-02').Count-eq 0) 'Second-center recovery only ranks same-center candidates'
    Check ((Request Get "/api/cupos/$slot2/candidatos" $secLimited).status-eq 403) 'Restricted secretary cannot inspect second-center slot'
    Check ((Request Post "/api/cupos/$slot2/ofertas" $sec @{pacienteId='PAC-022'}).status-eq 409) 'Even multicenter secretary cannot offer slot to other-center candidate'
    $offer2=Request Post "/api/cupos/$slot2/ofertas" $sec @{pacienteId='PAC-070'}
    Check ($offer2.status-eq 200 -and $offer2.body.actorId-eq 'SEC-DEMO-01') 'Second-center offer keeps authenticated secretary identity'
    Check ($offer2.body.actor.usuarioId-eq $offer2.body.actorId -and $offer2.body.actor.nombreCompleto-eq $s.body.nombreCompleto -and
        $offer2.body.actor.rol-eq 'secretaria' -and $null-eq $offer2.body.actorRespuesta) 'Offer has consistent actor and no invented response actor'
    Check ((Request Post "/api/ofertas/$($offer2.body.id)/respuesta" $secLimited @{respuesta='acepto'}).status-eq 403) 'Restricted secretary cannot accept second-center offer'
    $recover2=Request Post "/api/ofertas/$($offer2.body.id)/respuesta" $sec @{respuesta='acepto'}
    Check ($recover2.status-eq 200 -and $recover2.body.citaCreada.centroId-eq 'CEN-02' -and
        $recover2.body.citaCreada.origen.creadaPor.usuarioId-eq 'SEC-DEMO-01' -and $recover2.body.citaCreada.profesionalId-eq 'PROF-09') 'Second-center recovered appointment retains center, doctor and same secretary'
    Check ((Request Get '/api/notificaciones/resumen' $med2).body.total-eq 2 -and (Request Get '/api/notificaciones/resumen' $med).body.total-eq 0) 'Second-center notifications isolated from first-center doctor'
    Check ((Request Get $agenda $sec).status-eq 200) 'Same session can return to first center after second-center operations'
    $reminderKey=[guid]::NewGuid().ToString('N')
    $reminder=Request Post '/api/recordatorios/CIT-0049' $secLimited @{resultado='contesto'} $true 'SEC-DEMO-01' $reminderKey
    Check ($reminder.status-eq 200 -and $reminder.body.actor.usuarioId-eq 'SEC-DEMO-02' -and $reminder.body.actor.nombreCompleto-eq $limitedLogin.body.nombreCompleto -and
        $reminder.body.actor.rol-eq 'secretaria') 'Reminder records authenticated actor instead of forged header'
    $reminderList=(Request Get '/api/recordatorios?fecha=2026-12-16&centroId=CEN-01' $sec).body | Where-Object citaId -eq 'CIT-0049'
    Check ($reminderList.actor.usuarioId-eq $reminder.body.actor.usuarioId -and $reminderList.registradoEn-eq $reminder.body.registradoEn) 'Reminder read resolves saved actor'

    # BE-16: the reference date is 16-Dec. Confirmation/cancellation are still allowed.
    $futureAgenda='/api/agenda?fecha=2026-12-17&centroId=CEN-01'
    $future=(Request Get $futureAgenda $sec).body.citas|Where-Object id -eq 'CIT-0068'
    Check ($future.estado-eq 'confirmada' -and $future.accionesPermitidas -contains 'cancelada' -and
        $future.accionesPermitidas -notcontains 'llego' -and $future.accionesPermitidas -notcontains 'no_asistio') 'Future date filters attendance actions, not cancellation'
    foreach($dest in 'llego','no_asistio'){
        $blocked=RequestProblem '/api/citas/CIT-0068/transiciones' $sec @{destino=$dest;version=$future.version}
        CheckFutureProblem $blocked "Future date rejects $dest with ProblemDetails"
    }
    $unchanged=(Request Get $futureAgenda $sec).body.citas|Where-Object id -eq 'CIT-0068'
    Check ($unchanged.estado-eq $future.estado -and $unchanged.version-eq $future.version) 'Rejected attendance does not change state or version'
    $pending=(Request Get $futureAgenda $sec).body.citas|Where-Object id -eq 'CIT-0061'
    $cf=Request Post '/api/citas/CIT-0061/transiciones' $sec @{destino='confirmada';version=$pending.version}
    Check ($cf.status-eq 200 -and $cf.body.cita.estado-eq 'confirmada') 'Future confirmation allowed'
    $cfCancel=Request Post '/api/citas/CIT-0061/transiciones' $sec @{destino='cancelada';version=$cf.body.cita.version}
    Check ($cfCancel.status-eq 200 -and $cfCancel.body.cupoLiberado) 'Future cancellation still releases eligible slot'
    # Simulate a persisted arrival from the next day and a demo restart returning to
    # its reference date. No synthetic state is written directly to the database.
    Check ((Request Post '/api/demo/reloj' $sec @{ahora='2026-12-17T09:00:00-03:00'}).status-eq 200) 'Advance isolated business clock'
    $arrival=Request Post '/api/citas/CIT-0068/transiciones' $sec @{destino='llego';version=$future.version}
    Check ($arrival.status-eq 200 -and $arrival.body.cita.estado-eq 'llego') 'Same calendar date arrival allowed'
    # Reproduce the previous database login format only inside this isolated test DB.
    # Restart must upgrade names without changing IDs, stored sessions or credentials.
    $legacySql='UPDATE "DemoUsers" SET "Login"=CASE WHEN "ProfessionalId"=''PROF-01'' THEN ''medico.demo'' ELSE ''medico.'' || lower("ProfessionalId") || ''.demo'' END WHERE "Role"=''medico'';'
    $legacySql|docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -q
    if($LASTEXITCODE-ne 0){throw 'Failed to stage old demo login fixtures'}
    docker compose -p $project -f backend/compose.yml restart api
    if($LASTEXITCODE-ne 0){throw 'Demo API restart failed.'}
    Wait-Api
    $reference=(Request Get '/api/sistema/reloj' $sec).body
    Check (([DateTimeOffset]$reference.ahora).ToString('yyyy-MM-dd')-eq '2026-12-16') 'Demo restart resets clock, not saved data'
    $saved2=(Request Get $agenda2 $sec).body.citas|Where-Object id -eq $recover2.body.citaCreada.id
    Check ($saved2.centroId-eq 'CEN-02' -and $saved2.estado-eq 'agendada' -and (Request Get '/api/auth/me' $sec).body.centros.Count-eq 2 -and
        (Request Get '/api/notificaciones/resumen' $med2).body.total-eq 2) 'Second-center recovery, authorization and notices persist across restart'
    Check ($saved2.historialEstados.Count-eq 1 -and $saved2.historialEstados[0].actor.usuarioId-eq 'SEC-DEMO-01' -and
        $saved2.origen.creadaPor.rol-eq 'secretaria' -and $saved2.historialEstados[0].id-eq $recover2.body.citaCreada.historialEstados[0].id) 'Stored second-center creation audit survives restart'
    $nameSql='SELECT "Login" FROM "DemoUsers" WHERE "Role"=''medico'' ORDER BY "ProfessionalId";'
    $migratedLogins=@($nameSql|docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A)
    Check ($LASTEXITCODE-eq 0 -and ($migratedLogins -join ',')-eq ($namedDoctorLogins -join ',')) 'Existing technical login names upgraded in place after restart'
    $afterUpgrade=(Request Get '/api/auth/me' $med).body
    Check ($afterUpgrade.usuarioId-eq 'MED-PROF-01' -and $afterUpgrade.profesionalId-eq 'PROF-01') 'Doctor session remains valid after login upgrade'
    $newNameSession=New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $newNameLogin=Login $namedDoctorLogins[0] $newNameSession
    Check ($newNameLogin.status-eq 200 -and $newNameLogin.body.usuarioId-eq 'MED-PROF-01') 'Named login works after upgrade with same demo password'
    $futureVisit=Request Get '/api/citas/CIT-0068/atencion' $med
    Check ($futureVisit.status-eq 200 -and $futureVisit.body.estado-eq 'llego' -and -not $futureVisit.body.puedeRegistrar) 'Persisted future arrival is retained; closing action disabled'
    $blockedVisit=RequestProblem '/api/citas/CIT-0068/atencion' $med @{version=$futureVisit.body.version;motivo='Simulated reason';hallazgos='Simulated findings';resultado='Simulated outcome'}
    CheckFutureProblem $blockedVisit 'Future medical close rejected with ProblemDetails'
    $preserved=(Request Get '/api/citas/CIT-0068/atencion' $med).body
    Check ($preserved.estado-eq 'llego' -and $preserved.version-eq $futureVisit.body.version -and $null-eq $preserved.atencion) 'Blocked close preserves persisted state and leaves no clinical note'
    $logs=docker compose -p $project -f backend/compose.yml logs api
    Check ($LASTEXITCODE-eq 0 -and ($logs|Out-String)-match 'future appointments with attendance states') 'Startup detects future persisted attendance without rewriting history'
    Check ((Request Post '/api/demo/escenarios/CA1' $sec).status-eq 200) 'Authorized isolated reset preserves session'
    Check ((Request Get $agenda2 $sec).body.citas.Count-eq 4 -and (Request Get '/api/auth/me' $sec).body.centros.Count-eq 2 -and
        (Request Get '/api/lista-espera?centroId=CEN-02' $sec).body.pacientes.Count-eq 4) 'Reset restores second-center baseline and preserves multicenter grants'
    Write-Host 'PASS: BE-19 same secretary, second center, recovery, persistence and isolation.' -ForegroundColor Green
    $search='/api/citas/buscar?q=pac'
    Check ((Request Get $search $anon).status-eq 401) 'Search requires session'
    Check ((Request Get $search $jef).status-eq 403) 'Manager cannot search patients'
    Check ((Request Get "$search&centroId=CEN-02" $secLimited).status-eq 403) 'Search cannot cross unauthorized centers'
    Check ((Request Get "$search&profesionalId=PROF-02" $med).status-eq 403) 'Search cannot cross doctors'
    $own=(Request Get "$search&usuarioId=SEC-DEMO-01&tamanoPagina=100" $med).body
    Check ($own.total-gt 0 -and @($own.citas|Where-Object {$_.profesional.profesionalId-ne 'PROF-01'}).Count-eq 0) 'Search ignores forged actor'
    $catalog=(Request Get '/api/catalogos' $med).body.profesionales
    Check ($catalog.Count-eq 1 -and $catalog[0].id-eq 'PROF-01' -and $catalog[0].nombreCompleto) 'Doctor catalog scoped'
    Check ((Request Get '/api/catalogos' $jef).body.profesionales.Count-eq 0) 'Manager catalog excludes identities'
    $first=(Request Get "$search&tamanoPagina=100" $sec).body
    $last=(Request Get "$search&tamanoPagina=100&pagina=2" $sec).body
    $all=$first.citas+$last.citas
    Check ($first.total-eq 153 -and $last.citas.Count-eq 53 -and ($all.id|Sort-Object -Unique).Count-eq 153) 'Three days with stable pages'
    Check (($all|ConvertTo-Json -Depth 6) -notmatch 'telefono|email|correo|hallazgos|riesgoInasistencia|motivo|observaciones') 'Minimal search projection'
    # ASCII-only regex: Windows PowerShell 5.1 reads UTF-8 scripts without BOM as ANSI.
    $sample=$all|Where-Object {$_.pacienteNombreCompleto -and $_.pacienteNombreCompleto.Normalize([Text.NormalizationForm]::FormD) -match '\p{M}'}|Select-Object -First 1
    Check ($null-ne $sample) 'Search returns a synthetic patient with a diacritic'
    $folded=$sample.pacienteNombreCompleto.Normalize([Text.NormalizationForm]::FormD).ToUpperInvariant() -replace '\p{M}',''
    foreach($term in @($folded,$folded.Split(' ')[0],$folded.Split(' ')[-1],$sample.pacienteId,$sample.pacienteId.Substring(2))){
        $hits=(Request Get "/api/citas/buscar?q=$([uri]::EscapeDataString($term))&tamanoPagina=100" $sec).body
        Check ($hits.citas.id -contains $sample.id) 'Accent-insensitive name, surname or PAC'
    }
    foreach($bad in 'pagina=0','tamanoPagina=101','estado=error','fechaDesde=2026-12-18&fechaHasta=2026-12-16'){
        Check ((Request Get "$search&$bad" $sec).status-eq 400) "Reject $bad"
    }
    $day=(Request Get "$agenda&profesionalId=PROF-01" $sec).body
    foreach($state in 'agendada','confirmada','llego','atendida','cancelada','no_asistio'){
        $filtered=(Request Get "$agenda&profesionalId=PROF-01&estado=$state" $sec).body
        $hits=(Request Get "$search&centroId=CEN-01&profesionalId=PROF-01&estado=$state&fechaDesde=2026-12-16&fechaHasta=2026-12-16" $sec).body
        Check ($hits.total-eq $day.totales.$state -and $filtered.citas.Count-eq $hits.total -and
            ($filtered.totales|ConvertTo-Json) -eq ($day.totales|ConvertTo-Json)) "Global counts and combined filters $state"
    }
    # BE-18: an isolated reset must clear only this demo's notification history.
    $noticePath='/api/notificaciones'
    $noticeSummary='/api/notificaciones/resumen'
    $noticeOther=$doctorSession # Last doctor tested is PROF-10 in CEN-02.
    Check ((Request Get $noticePath $anon).status-eq 401) 'Notifications require authentication'
    Check ((Request Get $noticePath $sec).status-eq 403) 'Secretary cannot read doctor notifications'
    Check ((Request Get $noticeSummary $jef).status-eq 403) 'Manager cannot read doctor notifications'
    $emptyNotices=(Request Get $noticeSummary $med).body
    Check ($emptyNotices.total-eq 0 -and $emptyNotices.noLeidas-eq 0) 'Isolated reset clears notifications; no fabricated imported notices'
    Check ((Request Get "${noticePath}?pagina=0" $med).status-eq 400) 'Notifications reject invalid page'
    $t=Request Post '/api/citas/CIT-0068/transiciones' $sec @{destino='cancelada';version=1}
    Check ($t.status-eq 200 -and $null-ne $t.body.cupoLiberado) 'Real cancellation after authentication'
    Check ($t.body.cita.historialEstados[0].desde-eq 'confirmada' -and $t.body.cita.historialEstados[0].hacia-eq 'cancelada' -and
        $t.body.cita.historialEstados[0].actor.usuarioId-eq 'SEC-DEMO-01' -and $t.body.cita.historialEstados[0].correlationId -and
        $t.body.cupoLiberado.liberadoPor.nombreCompleto-eq $s.body.nombreCompleto) 'Cancellation exposes real actor, event and correlation ID'
    $cancelNotices=(Request Get $noticePath $med).body
    Check ($cancelNotices.total-eq 1 -and $cancelNotices.notificaciones[0].tipo-eq 'cita_cancelada' -and
        $cancelNotices.notificaciones[0].citaId-eq 'CIT-0068' -and -not $cancelNotices.notificaciones[0].leida) 'Cancellation creates one unread notice for treating doctor'
    Check ((Request Get $noticeSummary $noticeOther).body.total-eq 0) 'Other doctor has no cancellation notice'
    $o=Request Post "/api/cupos/$($t.body.cupoLiberado.id)/ofertas" $sec @{pacienteId='PAC-022'}
    Check ($o.status-eq 200 -and $o.body.actorId-eq 'SEC-DEMO-01') 'Offer actor comes from session, forged header ignored'
    Check ($o.body.actor.usuarioId-eq $o.body.actorId -and $o.body.actor.nombreCompleto-eq $s.body.nombreCompleto -and $o.body.actor.rol-eq 'secretaria') 'Offer matches normalized secretary identity'
    if($IncludeClinical -or $IncludeVisit){
        $d=Request Get $agenda $sec
        $imported=$d.body.citas|Where-Object id -eq 'CIT-0001'|Select-Object -First 1
        Check ($imported.paciente.nombreCompleto -and $imported.profesional.nombreCompleto -and $imported.paciente.edad-gt 0) 'Agenda has synthetic patient/professional identities and age'
        Check ($imported.origen.tipo-eq 'importada' -and $null-eq $imported.origen.creadaPor -and $null-eq $imported.origen.creadaEn) 'Imported appointment does not fabricate creator/date'
        Check ($imported.historialEstados.Count-eq 0) 'Imported appointment does not fabricate historical state events'
        Check ($null-eq $imported.paciente.contacto -and $null-eq $imported.ficha) 'Agenda does not expose contact or clinical data'
        $p=Request Get '/api/pacientes/PAC-014/resumen' $sec
        Check ($p.status-eq 200 -and $p.body.nombreCompleto -and $p.body.datosFicticios -and $p.body.contacto.correo-like '*@example.invalid') 'Secretary administrative profile'
        $h=Request Get '/api/pacientes/PAC-014/asistencias' $sec
        Check ($h.status-eq 200 -and @($h.body.asistencias).Count-gt 0 -and @($h.body.asistencias|Where-Object fuente -ne 'original').Count-eq 0) 'Attendance source preserved'
        Check ((Request Get '/api/pacientes/PAC-070/resumen' $secLimited).status-eq 403) 'Other center administrative profile denied to restricted secretary'
        Check ((Request Get '/api/pacientes/PAC-014/ficha' $sec).status-eq 403) 'Secretary denied clinical record'
        Check ((Request Get '/api/pacientes/PAC-014/ficha' $med).status-eq 403) 'Doctor denied before care relationship'
        Check ((Request Get '/api/pacientes/PAC-014/ficha' $jef).status-eq 403) 'Manager denied clinical record'
        Check ($o.body.paciente.nombreCompleto -and $o.body.paciente.pacienteId-eq 'PAC-022') 'Offer includes minimum identity'
        $reject=Request Post "/api/ofertas/$($o.body.id)/respuesta" $secLimited @{respuesta='rechazo'} $true 'SEC-DEMO-01'
        Check ($reject.status-eq 200 -and $reject.body.siguienteOferta.pacienteId-eq 'PAC-014') 'CA2 ranking remains intact'
        Check ($reject.body.oferta.actor.usuarioId-eq 'SEC-DEMO-01' -and $reject.body.oferta.actorRespuestaId-eq 'SEC-DEMO-02' -and
            $reject.body.oferta.actorRespuesta.usuarioId-eq 'SEC-DEMO-02' -and $reject.body.oferta.actorRespuesta.nombreCompleto-eq $limitedLogin.body.nombreCompleto -and
            $reject.body.siguienteOferta.actor.usuarioId-eq 'SEC-DEMO-02') 'Offer creator and different responding secretary remain distinct'
        Check ((Request Get $noticeSummary $med).body.total-eq 1) 'Rejected offer does not generate a doctor notice'
        $acceptKey=[guid]::NewGuid().ToString('N')
        $acceptPath="/api/ofertas/$($reject.body.siguienteOferta.id)/respuesta"
        $accept=Request Post $acceptPath $sec @{respuesta='acepto'} $true 'SEC-DEMO-02' $acceptKey
        Check ($accept.status-eq 200 -and $accept.body.citaCreada.origen.tipo-eq 'recuperada' -and $accept.body.citaCreada.origen.creadaPor.usuarioId-eq 'SEC-DEMO-01' -and $accept.body.citaCreada.origen.creadaEn) 'Recovered appointment provenance from real event'
        Check ($accept.body.oferta.actor.usuarioId-eq 'SEC-DEMO-02' -and $accept.body.oferta.actorRespuesta.usuarioId-eq 'SEC-DEMO-01' -and
            $accept.body.citaCreada.origen.creadaPor.nombreCompleto-eq $accept.body.oferta.actorRespuesta.nombreCompleto -and
            $accept.body.citaCreada.origen.creadaPor.rol-eq 'secretaria') 'Acceptance and creation share actual normalized responder identity'
        $historyOffers=(Request Get "/api/cupos/$($t.body.cupoLiberado.id)/ofertas" $sec).body
        Check ($historyOffers.Count-eq 2 -and @($historyOffers|Where-Object {-not $_.actor.nombreCompleto -or -not $_.actorRespuesta.nombreCompleto}).Count-eq 0) 'Offer history displays actor and responder names'
        $managerOffers=(Request Get "/api/cupos/$($t.body.cupoLiberado.id)/ofertas" $jef).body
        Check ($managerOffers.Count-eq 2 -and $managerOffers[0].actor.rol-eq 'secretaria' -and $null-eq $managerOffers[0].paciente) 'Manager offer audit retains staff attribution without patient identity enrichment'
        $acceptedAgain=Request Post $acceptPath $sec @{respuesta='acepto'} $true 'SEC-DEMO-02' $acceptKey
        Check ($acceptedAgain.status-eq 200 -and $acceptedAgain.body.citaCreada.id-eq $accept.body.citaCreada.id) 'Recovery replay returns same appointment'
        $notices=(Request Get $noticePath $med).body
        $recNotice=$notices.notificaciones|Where-Object tipo -eq 'cita_recuperada'|Select-Object -First 1
        Check ($notices.total-eq 2 -and @($notices.notificaciones|Where-Object tipo -eq 'cita_recuperada').Count-eq 1 -and
            $recNotice.citaId-eq $accept.body.citaCreada.id -and $recNotice.profesionalId-eq 'PROF-01' -and
            $recNotice.cita.pacienteId-eq 'PAC-014' -and $recNotice.cita.especialidad.codigo -and -not $recNotice.leida) 'Recovery generates one persisted notice with minimal appointment data'
        Check (($notices|ConvertTo-Json -Depth 8)-notmatch 'telefono|email|correo|hallazgos|observaciones|medicamentos') 'Notification projection excludes clinical and contact data'
        $unread=(Request Get "${noticePath}?soloNoLeidas=true&tamanoPagina=1" $med).body
        Check ($unread.total-eq 2 -and $unread.notificaciones.Count-eq 1) 'Unread notification pagination'
        $readPath="$noticePath/$($recNotice.id)/leer"
        Check ((Request Patch $readPath $noticeOther).status-eq 404) 'Other doctor cannot mark foreign notification read'
        Check ((Request Patch $readPath $sec).status-eq 403) 'Secretary cannot mark a doctor notification'
        $noReadCsrf=New-Object Microsoft.PowerShell.Commands.WebRequestSession
        $noReadCsrf.Cookies=$med.Cookies
        Check ((Request Patch $readPath $noReadCsrf $null $false).status-eq 403) 'Mark read requires CSRF'
        $marked=Request Patch $readPath $med
        $repeatRead=Request Patch $readPath $med
        Check ($marked.status-eq 200 -and $marked.body.leida -and $marked.body.leidaEn -and
            $repeatRead.status-eq 200 -and $repeatRead.body.leidaEn-eq $marked.body.leidaEn) 'Mark read is persistent and idempotent'
        $afterMark=(Request Get $noticeSummary $med).body
        Check ($afterMark.total-eq 2 -and $afterMark.noLeidas-eq 1) 'Read notification updates unread badge'
        $stillUnread=(Request Get "${noticePath}?soloNoLeidas=true" $med).body
        Check ($stillUnread.total-eq 1 -and $stillUnread.notificaciones[0].tipo-eq 'cita_cancelada') 'Unread filter excludes marked notice'
        $f=Request Get '/api/pacientes/PAC-014/ficha' $med
        Check ($f.status-eq 200 -and $f.body.datosFicticios -and $f.body.paciente.pacienteId-eq 'PAC-014' -and @($f.body.atenciones).Count-gt 0) 'Authorized doctor reads synthetic clinical record'
        Check (@($f.body.atenciones|Where-Object fuente -ne 'simulada').Count-eq 0 -and @($f.body.resultados|Where-Object fuente -ne 'simulada').Count-eq 0) 'Every clinical record/result marked simulated'
        $sql=@'
SELECT count(*) FILTER (WHERE "Result"='permitido') || ',' || count(*) FILTER (WHERE "Result"='denegado')
FROM "ClinicalAccessEvents" WHERE "PatientId"='PAC-014' AND "Resource"='ficha';
'@
        $audit=$sql | docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
        Check ($LASTEXITCODE-eq 0 -and ($audit|Out-String).Trim()-eq '1,3') 'Clinical access audit: one allowed and three denied'
        $auditActors=@'
SELECT count(*) FROM "ClinicalAccessEvents" e JOIN "DemoUsers" u ON u."Id"=e."ActorId"
WHERE e."PatientId"='PAC-014' AND u."Name"<>'' AND u."Role" IN ('secretaria','medico','jefatura');
'@
        $resolvedAudit=$auditActors | docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
        Check ($LASTEXITCODE-eq 0 -and ($resolvedAudit|Out-String).Trim()-eq '4') 'Restricted clinical access audit resolves real names and roles without exposing it to the UI'
        Write-Host 'PASS: BE-08/09 identity, provenance, clinical access and audit.' -ForegroundColor Green
        if($IncludeVisit){
            $cita=$accept.body.citaCreada
            $visitPath="/api/citas/$($cita.id)/atencion"
            $note=@{version=$cita.version;motivo='Consulta demostrativa';hallazgos='Hallazgos de ejemplo sin datos reales';resultado='Visita simulada completada';observaciones='Registro ficticio de validacion'}
            Check ((Request Get $visitPath $med).status-eq 200) 'Doctor reads own visit status'
            Check ((Request Post $visitPath $med $note).status-eq 409) 'Doctor cannot complete before arrival'
            Check ((Request Post $visitPath $sec $note).status-eq 403) 'Secretary cannot write clinical visit'
            Check ((Request Post $visitPath $jef $note).status-eq 403) 'Manager cannot write clinical visit'
            $other=New-Object Microsoft.PowerShell.Commands.WebRequestSession
            Check ((Login 'medico.prof-02.demo' $other).status-eq 200) 'Second doctor authenticated'
            Check ((Request Post $visitPath $other $note).status-eq 403) 'Other professional cannot close this visit'
            $confirmed=Request Post "/api/citas/$($cita.id)/transiciones" $sec @{destino='confirmada';version=$cita.version}
            Check ($confirmed.status-eq 200) 'Confirmed recovered appointment'
            $arrived=Request Post "/api/citas/$($cita.id)/transiciones" $sec @{destino='llego';version=$confirmed.body.cita.version}
            Check ($arrived.status-eq 200 -and $arrived.body.cita.estado-eq 'llego') 'Secretary records arrival'
            Check (($arrived.body.cita.historialEstados.hacia -join ',')-eq 'agendada,confirmada,llego' -and
                $arrived.body.cita.historialEstados[2].actor.usuarioId-eq 'SEC-DEMO-01') 'Arrival state history ordered by real transition chain'
            Check ((Request Post "/api/citas/$($cita.id)/transiciones" $sec @{destino='atendida';version=$arrived.body.cita.version}).status-eq 403) 'Clinical secretary cannot bypass medical note'
            $note.version=$arrived.body.cita.version
            $empty=@{version=$note.version;motivo='';hallazgos='';resultado=''}
            Check ((Request Post $visitPath $med $empty).status-eq 400) 'Required clinical text enforced'
            $key=[guid]::NewGuid().ToString('N')
            $closed=Request Post $visitPath $med $note $true 'SEC-DEMO-02' $key
            Check ($closed.status-eq 200 -and $closed.body.estado-eq 'atendida' -and $closed.body.atencion.actorId-eq 'MED-PROF-01' -and $closed.body.atencion.datosFicticios) 'Doctor closes arrived appointment with persisted synthetic clinical note'
            Check ($closed.body.atencion.actor.usuarioId-eq $closed.body.atencion.actorId -and $closed.body.atencion.actor.nombreCompleto-eq $m.body.nombreCompleto -and
                $closed.body.atencion.actor.rol-eq 'medico') 'Clinical visit author is the persisted physician not forged secretary'
            $same=Request Post $visitPath $med $note $true 'SEC-DEMO-02' $key
            Check ($same.status-eq 200 -and $same.body.atencion.registradaEn-eq $closed.body.atencion.registradaEn) 'Idempotent medical close'
            Check ((Request Post $visitPath $med $note).status-eq 409) 'Finalized note cannot be overwritten'
            $read=Request Get $visitPath $med
            Check ($read.body.atencion.hallazgos-eq $note.hallazgos -and -not $read.body.puedeRegistrar) 'Saved findings available in read-only visit'
            $f2=Request Get '/api/pacientes/PAC-014/ficha' $med
            Check ($f2.status-eq 200 -and @($f2.body.visitasRegistradas|Where-Object citaId -eq $cita.id).Count-eq 1) 'Clinical record includes recorded visit'
            $closedAgenda=(Request Get $futureAgenda $sec).body.citas|Where-Object id -eq $cita.id
            Check (($closedAgenda.historialEstados.hacia -join ',')-eq 'agendada,confirmada,llego,atendida' -and
                $closedAgenda.historialEstados[3].actor.usuarioId-eq 'MED-PROF-01' -and $closedAgenda.historialEstados[3].actor.rol-eq 'medico' -and
                $f2.body.visitasRegistradas[0].actor.usuarioId-eq $read.body.atencion.actor.usuarioId -and
                @($closedAgenda.historialEstados.id|Sort-Object -Unique).Count-eq 4) 'Appointment and clinical record share persisted authors without duplicate transitions'
            Check ($read.body.especialidad.codigo -and $read.body.especialidad.codigo-eq $cita.especialidad.codigo -and
                $closed.body.atencion.especialidad.codigo-eq $cita.especialidad.codigo -and
                $f2.body.visitasRegistradas[0].especialidad.codigo-eq $cita.especialidad.codigo) 'Visit and record keep appointment specialty'
            $visitSql="SELECT (SELECT count(*) FROM `"ClinicalVisits`") || ',' || (SELECT count(*) FROM `"AppointmentEvents`" WHERE `"ActorId`"='MED-PROF-01' AND `"FromState`"='llego' AND `"ToState`"='atendida');"
            $auditVisit=$visitSql | docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
            Check ($LASTEXITCODE-eq 0 -and ($auditVisit|Out-String).Trim()-eq '1,1') 'Exactly one clinical note and one state transition audit event'
            $updatedNotices=(Request Get $noticePath $med).body
            Check ($updatedNotices.total-eq 4 -and @($updatedNotices.notificaciones|Where-Object tipo -eq 'cita_actualizada').Count-eq 2) 'Relevant confirmation and arrival generate notices; doctor own close does not duplicate'
            Write-Host 'PASS: BE-11 authenticated doctor visit, findings, finalization and audit.' -ForegroundColor Green
            Write-Host 'PASS: BE-20 normalized attribution, provenance and persisted audit.' -ForegroundColor Green
        }
        $beforeNoticeRestart=(Request Get $noticeSummary $med).body
        docker compose -p $project -f backend/compose.yml restart api
        if($LASTEXITCODE-ne 0){throw 'Notification persistence API restart failed.'}
        Wait-Api
        $afterNoticeRestart=(Request Get $noticeSummary $med).body
        $savedNotice=(Request Get $noticePath $med).body.notificaciones|Where-Object id -eq $recNotice.id
        Check ($beforeNoticeRestart.total-eq $afterNoticeRestart.total -and $beforeNoticeRestart.noLeidas-eq $afterNoticeRestart.noLeidas -and
            $savedNotice.leida -and $savedNotice.leidaEn-eq $marked.body.leidaEn) 'Notifications and read timestamps survive API restart'
        Check ((Request Get $noticeSummary $noticeOther).body.total-eq 0) 'Notification isolation survives API restart'
        Write-Host 'PASS: BE-18 persistent doctor notifications and isolation.' -ForegroundColor Green
    }
    Check ((Request Post '/api/auth/logout' $sec).status-eq 204) 'Logout succeeded'
    Check ((Request Get $agenda $sec).status-eq 401) 'Logged-out session denied'
    if($IncludeRateLimit){
        # Fresh isolated process, actual configured limiter. A real incorrect
        # password first, then fast invalid credential requests in the same window.
        docker compose -p $project -f backend/compose.yml restart api
        if($LASTEXITCODE-ne 0){throw 'Rate-limit test restart failed.'}
        Wait-Api
        $rateSession=New-Object Microsoft.PowerShell.Commands.WebRequestSession
        $timer=[Diagnostics.Stopwatch]::StartNew()
        $wrong=RequestProblem '/api/auth/login' $rateSession @{usuario='secretaria.demo';contrasena='incorrecta'}
        Check ($wrong.status-eq 401 -and $wrong.body.codigo-eq 'CREDENCIALES_INVALIDAS') 'Actual wrong password rejected in rate-limit window'
        $limited=0;$invalid=1
        foreach($attempt in 1..34){
            $result=RequestProblem '/api/auth/login' $rateSession @{usuario='secretaria.demo';contrasena=''}
            if($result.status-eq 401 -and $result.body.codigo-eq 'CREDENCIALES_INVALIDAS'){$invalid++}
            elseif($result.status-eq 429 -and $result.type-eq 'application/problem+json' -and $result.body.codigo-eq 'DEMASIADOS_INTENTOS'){$limited++}
            else{throw "Unexpected login attempt result: $($result.status)"}
        }
        Check ($timer.Elapsed.TotalSeconds-lt 60 -and $invalid-eq 30 -and $limited-eq 5) "Fixed window blocks attempts over 30 without changing security controls ($invalid rejected credentials, $limited throttled)"
        $correct=RequestProblem '/api/auth/login' $rateSession @{usuario='secretaria.demo';contrasena=$env:MEDISLOT_DEMO_PASSWORD}
        Check ($correct.status-eq 429 -and $correct.body.codigo-eq 'DEMASIADOS_INTENTOS') 'Valid credentials cannot bypass exhausted login window'
        Check ((Request Get '/api/auth/me' $rateSession).status-eq 401) 'Rate-limited attempts never create sessions'
        $timer.Stop()
        Write-Host 'PASS: BE-21 login rate-limit enforcement.' -ForegroundColor Green
    }
    Write-Host 'PASS: BE-07 authenticated operations, role/center scopes and waiting list.' -ForegroundColor Green
}finally{
    # Unique project; release subnet and containers, but retain its named DB
    # volume and built API image (used by the validated integration restart).
    docker compose -p $project -f backend/compose.yml down
    $env:MEDISLOT_API_PORT=$oldPort;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset;$env:MEDISLOT_DB_NAME=$oldDb;$env:MEDISLOT_AUTH_MODE=$oldMode;$env:MEDISLOT_DEMO_PASSWORD=$oldPassword
    Pop-Location
}
