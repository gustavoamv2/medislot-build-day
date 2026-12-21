param([switch]$IncludeClinical,[switch]$IncludeVisit)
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
    Check ((Request Get '/api/agenda?fecha=2026-12-16&centroId=CEN-02' $sec).status-eq 403) 'Other center denied'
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
    docker compose -p $project -f backend/compose.yml restart api
    if($LASTEXITCODE-ne 0){throw 'Demo API restart failed.'}
    Wait-Api
    $reference=(Request Get '/api/sistema/reloj' $sec).body
    Check (([DateTimeOffset]$reference.ahora).ToString('yyyy-MM-dd')-eq '2026-12-16') 'Demo restart resets clock, not saved data'
    $futureVisit=Request Get '/api/citas/CIT-0068/atencion' $med
    Check ($futureVisit.status-eq 200 -and $futureVisit.body.estado-eq 'llego' -and -not $futureVisit.body.puedeRegistrar) 'Persisted future arrival is retained; closing action disabled'
    $blockedVisit=RequestProblem '/api/citas/CIT-0068/atencion' $med @{version=$futureVisit.body.version;motivo='Simulated reason';hallazgos='Simulated findings';resultado='Simulated outcome'}
    CheckFutureProblem $blockedVisit 'Future medical close rejected with ProblemDetails'
    $preserved=(Request Get '/api/citas/CIT-0068/atencion' $med).body
    Check ($preserved.estado-eq 'llego' -and $preserved.version-eq $futureVisit.body.version -and $null-eq $preserved.atencion) 'Blocked close preserves persisted state and leaves no clinical note'
    $logs=docker compose -p $project -f backend/compose.yml logs api
    Check ($LASTEXITCODE-eq 0 -and ($logs|Out-String)-match 'future appointments with attendance states') 'Startup detects future persisted attendance without rewriting history'
    Check ((Request Post '/api/demo/escenarios/CA1' $sec).status-eq 200) 'Authorized isolated reset preserves session'
    $search='/api/citas/buscar?q=pac'
    Check ((Request Get $search $anon).status-eq 401) 'Search requires session'
    Check ((Request Get $search $jef).status-eq 403) 'Manager cannot search patients'
    Check ((Request Get "$search&centroId=CEN-02" $sec).status-eq 403) 'Search cannot cross centers'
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
    $t=Request Post '/api/citas/CIT-0068/transiciones' $sec @{destino='cancelada';version=1}
    Check ($t.status-eq 200 -and $null-ne $t.body.cupoLiberado) 'Real cancellation after authentication'
    $o=Request Post "/api/cupos/$($t.body.cupoLiberado.id)/ofertas" $sec @{pacienteId='PAC-022'}
    Check ($o.status-eq 200 -and $o.body.actorId-eq 'SEC-DEMO-01') 'Offer actor comes from session, forged header ignored'
    if($IncludeClinical -or $IncludeVisit){
        $d=Request Get $agenda $sec
        $imported=$d.body.citas|Where-Object id -eq 'CIT-0001'|Select-Object -First 1
        Check ($imported.paciente.nombreCompleto -and $imported.profesional.nombreCompleto -and $imported.paciente.edad-gt 0) 'Agenda has synthetic patient/professional identities and age'
        Check ($imported.origen.tipo-eq 'importada' -and $null-eq $imported.origen.creadaPor -and $null-eq $imported.origen.creadaEn) 'Imported appointment does not fabricate creator/date'
        Check ($null-eq $imported.paciente.contacto -and $null-eq $imported.ficha) 'Agenda does not expose contact or clinical data'
        $p=Request Get '/api/pacientes/PAC-014/resumen' $sec
        Check ($p.status-eq 200 -and $p.body.nombreCompleto -and $p.body.datosFicticios -and $p.body.contacto.correo-like '*@example.invalid') 'Secretary administrative profile'
        $h=Request Get '/api/pacientes/PAC-014/asistencias' $sec
        Check ($h.status-eq 200 -and @($h.body.asistencias).Count-gt 0 -and @($h.body.asistencias|Where-Object fuente -ne 'original').Count-eq 0) 'Attendance source preserved'
        Check ((Request Get '/api/pacientes/PAC-070/resumen' $sec).status-eq 403) 'Other center administrative profile denied'
        Check ((Request Get '/api/pacientes/PAC-014/ficha' $sec).status-eq 403) 'Secretary denied clinical record'
        Check ((Request Get '/api/pacientes/PAC-014/ficha' $med).status-eq 403) 'Doctor denied before care relationship'
        Check ((Request Get '/api/pacientes/PAC-014/ficha' $jef).status-eq 403) 'Manager denied clinical record'
        Check ($o.body.paciente.nombreCompleto -and $o.body.paciente.pacienteId-eq 'PAC-022') 'Offer includes minimum identity'
        $reject=Request Post "/api/ofertas/$($o.body.id)/respuesta" $sec @{respuesta='rechazo'}
        Check ($reject.status-eq 200 -and $reject.body.siguienteOferta.pacienteId-eq 'PAC-014') 'CA2 ranking remains intact'
        $accept=Request Post "/api/ofertas/$($reject.body.siguienteOferta.id)/respuesta" $sec @{respuesta='acepto'}
        Check ($accept.status-eq 200 -and $accept.body.citaCreada.origen.tipo-eq 'recuperada' -and $accept.body.citaCreada.origen.creadaPor.usuarioId-eq 'SEC-DEMO-01' -and $accept.body.citaCreada.origen.creadaEn) 'Recovered appointment provenance from real event'
        $f=Request Get '/api/pacientes/PAC-014/ficha' $med
        Check ($f.status-eq 200 -and $f.body.datosFicticios -and $f.body.paciente.pacienteId-eq 'PAC-014' -and @($f.body.atenciones).Count-gt 0) 'Authorized doctor reads synthetic clinical record'
        Check (@($f.body.atenciones|Where-Object fuente -ne 'simulada').Count-eq 0 -and @($f.body.resultados|Where-Object fuente -ne 'simulada').Count-eq 0) 'Every clinical record/result marked simulated'
        $sql=@'
SELECT count(*) FILTER (WHERE "Result"='permitido') || ',' || count(*) FILTER (WHERE "Result"='denegado')
FROM "ClinicalAccessEvents" WHERE "PatientId"='PAC-014' AND "Resource"='ficha';
'@
        $audit=$sql | docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
        Check ($LASTEXITCODE-eq 0 -and ($audit|Out-String).Trim()-eq '1,3') 'Clinical access audit: one allowed and three denied'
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
            Check ((Request Post "/api/citas/$($cita.id)/transiciones" $sec @{destino='atendida';version=$arrived.body.cita.version}).status-eq 403) 'Clinical secretary cannot bypass medical note'
            $note.version=$arrived.body.cita.version
            $empty=@{version=$note.version;motivo='';hallazgos='';resultado=''}
            Check ((Request Post $visitPath $med $empty).status-eq 400) 'Required clinical text enforced'
            $key=[guid]::NewGuid().ToString('N')
            $closed=Request Post $visitPath $med $note $true 'SEC-DEMO-02' $key
            Check ($closed.status-eq 200 -and $closed.body.estado-eq 'atendida' -and $closed.body.atencion.actorId-eq 'MED-PROF-01' -and $closed.body.atencion.datosFicticios) 'Doctor closes arrived appointment with persisted synthetic clinical note'
            $same=Request Post $visitPath $med $note $true 'SEC-DEMO-02' $key
            Check ($same.status-eq 200 -and $same.body.atencion.registradaEn-eq $closed.body.atencion.registradaEn) 'Idempotent medical close'
            Check ((Request Post $visitPath $med $note).status-eq 409) 'Finalized note cannot be overwritten'
            $read=Request Get $visitPath $med
            Check ($read.body.atencion.hallazgos-eq $note.hallazgos -and -not $read.body.puedeRegistrar) 'Saved findings available in read-only visit'
            $f2=Request Get '/api/pacientes/PAC-014/ficha' $med
            Check ($f2.status-eq 200 -and @($f2.body.visitasRegistradas|Where-Object citaId -eq $cita.id).Count-eq 1) 'Clinical record includes recorded visit'
            Check ($read.body.especialidad.codigo -and $read.body.especialidad.codigo-eq $cita.especialidad.codigo -and
                $closed.body.atencion.especialidad.codigo-eq $cita.especialidad.codigo -and
                $f2.body.visitasRegistradas[0].especialidad.codigo-eq $cita.especialidad.codigo) 'Visit and record keep appointment specialty'
            $visitSql="SELECT (SELECT count(*) FROM `"ClinicalVisits`") || ',' || (SELECT count(*) FROM `"AppointmentEvents`" WHERE `"ActorId`"='MED-PROF-01' AND `"FromState`"='llego' AND `"ToState`"='atendida');"
            $auditVisit=$visitSql | docker compose -p $project -f backend/compose.yml exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_demo -t -A
            Check ($LASTEXITCODE-eq 0 -and ($auditVisit|Out-String).Trim()-eq '1,1') 'Exactly one clinical note and one state transition audit event'
            Write-Host 'PASS: BE-11 authenticated doctor visit, findings, finalization and audit.' -ForegroundColor Green
        }
    }
    Check ((Request Post '/api/auth/logout' $sec).status-eq 204) 'Logout succeeded'
    Check ((Request Get $agenda $sec).status-eq 401) 'Logged-out session denied'
    Write-Host 'PASS: BE-07 authenticated operations, role/center scopes and waiting list.' -ForegroundColor Green
}finally{
    docker compose -p $project -f backend/compose.yml stop
    $env:MEDISLOT_API_PORT=$oldPort;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset;$env:MEDISLOT_DB_NAME=$oldDb;$env:MEDISLOT_AUTH_MODE=$oldMode;$env:MEDISLOT_DEMO_PASSWORD=$oldPassword
    Pop-Location
}
