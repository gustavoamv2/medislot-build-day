# Final hosted acceptance smoke against the published clean MediSlot v1.6 demo. Read-only application queries;
# login/logout create and revoke only our ephemeral sessions. No reset or clinical writes.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Net.Http
$base='https://medislot-build-day.onrender.com'
$original=Import-Csv -LiteralPath (Join-Path $PSScriptRoot '../data/agenda.csv') -Encoding UTF8
if(@($original).Count-ne 153){throw 'Expected 153 original challenge appointments in data/agenda.csv.'}
$clients=[System.Collections.Generic.List[System.Net.Http.HttpClient]]::new()
$authenticated=[System.Collections.Generic.List[System.Net.Http.HttpClient]]::new()
function Check([bool]$condition,[string]$message){
    if(!$condition){throw "FAIL: $message"}
    Write-Host "PASS: $message" -ForegroundColor Green
}
function NewClient {
    $handler=[System.Net.Http.HttpClientHandler]::new()
    $handler.UseCookies=$true
    $handler.AllowAutoRedirect=$false
    $client=[System.Net.Http.HttpClient]::new($handler)
    $client.Timeout=[TimeSpan]::FromSeconds(75)
    $clients.Add($client)
    return $client
}
function Request([System.Net.Http.HttpClient]$client,[string]$method,[string]$path,$body=$null,[bool]$csrf=$true) {
    if(!$path.StartsWith('/')){throw 'Expected relative path.'}
    $request=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::new($method),"$base$path")
    try{
        if($csrf){$request.Headers.Add('X-MediSlot-CSRF','1')}
        if($null-ne $body){
            $request.Content=[System.Net.Http.StringContent]::new(($body|ConvertTo-Json -Compress),[Text.Encoding]::UTF8,'application/json')
        }
        $response=$client.SendAsync($request).GetAwaiter().GetResult()
        try{
            $raw=$response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
            $json=$null
            if($raw){try{$json=$raw|ConvertFrom-Json -ErrorAction Stop}catch{}}
            $cookie=if($response.Headers.Contains('Set-Cookie')){($response.Headers.GetValues('Set-Cookie') -join ';')}else{''}
            $robots=if($response.Headers.Contains('X-Robots-Tag')){($response.Headers.GetValues('X-Robots-Tag') -join ';')}else{''}
            return [pscustomobject]@{status=[int]$response.StatusCode;body=$json;raw=$raw;cookie=$cookie;robots=$robots}
        }finally{$response.Dispose()}
    }finally{$request.Dispose()}
}
function Login([System.Net.Http.HttpClient]$client,[string]$user,[string]$role){
    $response=Request $client POST '/api/auth/login' @{usuario=$user;contrasena=$password}
    if($response.status-ne 200){throw "Login failed for $user (HTTP $($response.status); code $($response.body.codigo)). Check the application demo password and Render deployment; do not repeatedly retry."}
    Check ($response.status-eq 200 -and $response.body.rol-eq $role) "Authenticated $user with expected role"
    $authenticated.Add($client)
    Check ($response.cookie-match '(?i);\s*secure(?:;|$)' -and $response.cookie-match '(?i);\s*httponly(?:;|$)' -and $response.cookie-match '(?i);\s*samesite=strict(?:;|$)') "Secure, HttpOnly and SameSite=Strict cookie for $user"
    return $response.body
}
try{
    $anon=NewClient
    $health=Request $anon GET '/health'
    Check ($health.status-eq 200 -and $health.body.status-eq 'ok' -and $health.robots-match 'noindex') 'HTTPS health and anti-index header'
    $page=Request $anon GET '/login'
    Check ($page.status-eq 200 -and $page.raw-match '<app-root[\s>]' -and $page.raw-match '<script\b[^>]*\bsrc="main-[A-Za-z0-9]+\.js"') 'HTTPS hosted Angular login and production bundle'
    Check ((Request $anon GET '/api/auth/me').status-eq 401) 'Anonymous session rejected'
    Check ((Request $anon GET '/api/citas/buscar?q=PAC-9&centroId=CEN-02').status-eq 401) 'Anonymous patient search rejected'
    $secret=Read-Host 'Contrasena demo de Render (no se muestra ni se guarda)' -AsSecureString
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try{$password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$secret.Dispose()}
    Check ($password.Length-ge 20) 'Hosted demo password satisfies minimum length (20 characters)'
    $sec=NewClient
    Check ((Request $sec POST '/api/auth/login' @{usuario='secretaria.demo';contrasena=$password} $false).status-eq 403) 'Login without CSRF rejected'
    $session=Login $sec 'secretaria.demo' 'secretaria'
    Check ($session.centros.id-contains 'CEN-01' -and $session.centros.id-contains 'CEN-02') 'Same secretary authorized for both centers'
    $agenda=Request $sec GET '/api/agenda?fecha=2026-12-16&centroId=CEN-02'
    Check ($agenda.status-eq 200 -and @($agenda.body.citas).Count-gt 0 -and @($agenda.body.citas|Where-Object {$_.centroId-ne 'CEN-02'}).Count-eq 0) 'Second-center agenda isolated by center'
    Check (@($agenda.body.citas|Where-Object {$_.origen.tipo-eq 'simulada' -and $_.profesional.nombreCompleto -and $_.especialidad}).Count-gt 0) 'Second-center simulated provenance, professional identity and specialty'
    $search=Request $sec GET '/api/citas/buscar?q=PAC-9&centroId=CEN-02&tamanoPagina=100'
    Check ($search.status-eq 200 -and $search.body.total-eq 12 -and @($search.body.citas|Where-Object {$_.centro.id-ne 'CEN-02'}).Count-eq 0) 'BE-12 partial PAC search returns 12 authorized second-center results'
    $originalById=@{};foreach($row in $original){$originalById[$row.cita_id]=$row}
    $allOriginal=@();$allSecond=@()
    foreach($center in 'CEN-01','CEN-02'){
        $expected=if($center-eq 'CEN-01'){51}else{4}
        foreach($day in '2026-12-16','2026-12-17','2026-12-18'){
            $daily=Request $sec GET "/api/agenda?fecha=$day&centroId=$center"
            Check ($daily.status-eq 200 -and @($daily.body.citas).Count-eq $expected -and @($daily.body.citas|Where-Object centroId -ne $center).Count-eq 0) "Clean agenda $center $day ($expected appointments)"
            if($center-eq 'CEN-01'){$allOriginal+=@($daily.body.citas)}else{$allSecond+=@($daily.body.citas)}
            $slots=Request $sec GET "/api/cupos?fecha=$day&centroId=$center"
            Check ($slots.status-eq 200 -and $slots.raw-match '^\s*\[\s*\]\s*$') "No test slots $center $day"
        }
        $expectedWait=if($center-eq 'CEN-01'){38}else{4}
        $wait=Request $sec GET "/api/lista-espera?centroId=$center"
        Check ($wait.status-eq 200 -and @($wait.body.pacientes).Count-eq $expectedWait -and @($wait.body.pacientes|Where-Object centroId -ne $center).Count-eq 0) "Clean waiting list $center ($expectedWait entries)"
        $offers=Request $sec GET "/api/ofertas?desde=2026-12-16&hasta=2026-12-18&centroId=$center"
        Check ($offers.status-eq 200 -and $offers.raw-match '^\s*\[\s*\]\s*$') "No test offers $center"
    }
    $mismatch=@(foreach($cita in $allOriginal){
        $row=$originalById[[string]$cita.id]
        if(!$row){"$($cita.id): not in source";continue}
        $fields=@('pacienteId','profesionalId','boxId','especialidad.codigo','estado','version','origen.tipo')
        $actual=@($cita.pacienteId,$cita.profesionalId,$cita.boxId,$cita.especialidad.codigo,$cita.estado,$cita.version,$cita.origen.tipo)
        $expectedFields=@($row.paciente_id,$row.profesional_id,$row.box,$row.especialidad_codigo,$row.estado,1,'importada')
        $different=@(for($i=0;$i-lt $fields.Count;$i++){
            if([string]$actual[$i] -cne [string]$expectedFields[$i]){"$($fields[$i]) expected=$($expectedFields[$i]) actual=$($actual[$i])"}
        })
        if($different.Count-gt 0){"$($cita.id): $($different -join '; ')"}
    })
    $uniqueOriginal=@($allOriginal|ForEach-Object {$_.id}|Sort-Object -Unique).Count
    Write-Host "Source comparison: $($allOriginal.Count) appointments, $uniqueOriginal unique IDs, $($mismatch.Count) field mismatches."
    if($mismatch.Count){$mismatch|Select-Object -First 8|ForEach-Object {Write-Host "Mismatch: $_"}}
    Check ($allOriginal.Count-eq 153 -and $uniqueOriginal-eq 153 -and $mismatch.Count-eq 0) 'All 153 original appointments match the source IDs, patient, doctor, box, specialty, state and initial version'
    Check ($allSecond.Count-eq 12 -and @($allSecond|ForEach-Object {$_.id}|Sort-Object -Unique).Count-eq 12 -and @($allSecond|Where-Object {$_.origen.tipo-ne 'simulada' -or $_.version-ne 1}).Count-eq 0) '12 separate simulated second-center appointments with initial version'
    $risk=$allOriginal|Where-Object id -eq 'CIT-0049'
    Check ($risk.pacienteId-eq 'PAC-052' -and $risk.riesgoInasistencia.riesgo -and $risk.riesgoInasistencia.conteo-eq 2 -and $risk.riesgoInasistencia.fechas-contains '2026-10-05' -and $risk.riesgoInasistencia.fechas-contains '2026-11-20') 'CA5 original risk remains verified by the published API'
    $final=$allOriginal|Where-Object id -eq 'CIT-0001'
    Check ($final.estado-eq 'atendida' -and @($final.accionesPermitidas).Count-eq 0) 'CA4 attended appointment has no permitted transitions (read-only check)'
    $limited=NewClient
    $limitedSession=Login $limited 'secretaria2.demo' 'secretaria'
    Check ($limitedSession.centros.id-notcontains 'CEN-02' -and (Request $limited GET '/api/agenda?fecha=2026-12-16&centroId=CEN-02').status-eq 403 -and (Request $limited GET '/api/citas/buscar?q=PAC-9&centroId=CEN-02').status-eq 403) 'Restricted secretary cannot bypass center scope'
    $logins=@('medico.felipe.vidal','medico.tomas.araya','medico.javier.vega','medico.javier.vidal','medico.paula.fuentes','medico.fernanda.munoz','medico.diego.araya','medico.camila.vega','medico.tomas.soto','medico.isabel.campos')
    for($i=0;$i-lt $logins.Count;$i++){
        $prof='PROF-{0:D2}' -f ($i+1)
        $center=if($i-lt 8){'CEN-01'}else{'CEN-02'}
        $foreign=if($i-lt 8){'CEN-02'}else{'CEN-01'}
        $other=if($i-eq 0){'PROF-02'}elseif($i-eq 8){'PROF-10'}elseif($i-eq 9){'PROF-09'}else{'PROF-01'}
        $doc=NewClient
        $docSession=Login $doc $logins[$i] 'medico'
        Check ($docSession.profesionalId-eq $prof -and @($docSession.centros.id).Count-eq 1 -and $docSession.centros.id-contains $center) "Unique professional and center for $prof"
        $own=Request $doc GET "/api/medicos/me/agenda?fecha=2026-12-16&centroId=$center"
        Check ($own.status-eq 200 -and @($own.body.citas|Where-Object {$_.profesionalId-ne $prof -or $_.centroId-ne $center}).Count-eq 0) "Own agenda only for $prof"
        Check ((Request $doc GET "/api/citas/buscar?q=PAC&centroId=$center&profesionalId=$other").status-eq 403) "Other professional search denied for $prof"
        Check ((Request $doc GET "/api/medicos/me/agenda?fecha=2026-12-16&centroId=$foreign").status-eq 403) "Other center denied for $prof"
        $notices=Request $doc GET '/api/notificaciones/resumen'
        Check ($notices.status-eq 200 -and $null-ne $notices.body.total -and $null-ne $notices.body.noLeidas -and $notices.body.total-eq 0 -and $notices.body.noLeidas-eq 0) "Clean notification summary for $prof"
        $noticeList=Request $doc GET '/api/notificaciones'
        Check ($noticeList.status-eq 200 -and $null-ne $noticeList.body.total -and $noticeList.body.total-eq 0) "Clean notification list for $prof"
    }
    $manager=NewClient
    $managerSession=Login $manager 'jefatura.demo' 'jefatura'
    Check ((Request $manager GET '/api/agenda?fecha=2026-12-16&centroId=CEN-01').status-eq 403 -and (Request $manager GET '/api/citas/buscar?q=PAC&centroId=CEN-01').status-eq 403) 'Manager cannot access individual agenda or patient search'
    $report=Request $manager GET '/api/reportes/cupos?desde=2026-12-16&hasta=2026-12-18&centroId=CEN-01'
    Check ($report.status-eq 200 -and $report.body.liberados-eq 0 -and $report.body.recuperados-eq 0 -and $null-eq $report.body.tasaRecuperacion -and $report.body.inasistencias-eq 9) 'Manager aggregate report matches original challenge baseline'
    Check ((Request $sec GET '/api/notificaciones/resumen').status-eq 403) 'Secretary cannot access doctor notifications'
    Check ((Request $sec GET '/api/demo/escenarios').status-eq 403) 'Hosted demo scenarios disabled (no reset attempted)'
    foreach($c in $authenticated){
        Check ((Request $c POST '/api/auth/logout').status-eq 204 -and (Request $c GET '/api/auth/me').status-eq 401) 'Logout revokes hosted session'
    }
    $authenticated.Clear()
    Write-Host 'PASS: Final public HTTPS smoke, clean challenge baseline, 13 accounts, authorization and logout; no operational data changed.' -ForegroundColor Green
}finally{
    foreach($c in $authenticated){try{$null=Request $c POST '/api/auth/logout'}catch{}}
    foreach($c in $clients){$c.Dispose()}
    Remove-Variable password -ErrorAction SilentlyContinue
}
