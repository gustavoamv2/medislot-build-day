$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$oldPort=$env:MEDISLOT_API_PORT;$oldReset=$env:MEDISLOT_ALLOW_DEMO_RESET;$oldDb=$env:MEDISLOT_DB_NAME
$env:MEDISLOT_API_PORT='5084';$env:MEDISLOT_ALLOW_DEMO_RESET='true';$env:MEDISLOT_DB_NAME='medislot_demo'
$base='http://127.0.0.1:5084'
$project="medislot-be05-$([guid]::NewGuid().ToString('N').Substring(0,8))"
Add-Type -AssemblyName System.Net.Http
$client=[System.Net.Http.HttpClient]::new()
$client.Timeout=[TimeSpan]::FromSeconds(20)
function Check($condition,[string]$message){if(-not $condition){throw "FAIL: $message"};Write-Host "PASS: $message" -ForegroundColor Green}
function Request([string]$method,[string]$path,[string]$json=$null){
    $req=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::new($method),"$base$path")
    try{
        $req.Headers.Add('X-Usuario-Id','SEC-DEMO-01')
        $req.Headers.Add('Idempotency-Key',[guid]::NewGuid().ToString('N'))
        if($json){$req.Content=[System.Net.Http.StringContent]::new($json,[Text.Encoding]::UTF8,'application/json')}
        $res=$client.SendAsync($req).Result
        try{
            $body=$res.Content.ReadAsStringAsync().Result
            [pscustomobject]@{status=[int]$res.StatusCode;type=$res.Content.Headers.ContentType.MediaType;raw=$body}
        }finally{$res.Dispose()}
    }finally{$req.Dispose()}
}
function Problem($method,$path,$json,$status,$code){
    $r=Request $method $path $json
    Check ($r.status-eq $status -and $r.type-eq 'application/problem+json') "$method $path -> $status ProblemDetails"
    $p=$r.raw|ConvertFrom-Json
    Check ($p.status-eq $status -and $p.codigo-eq $code -and $p.detail -and $p.correlationId -and $r.raw-notmatch 'at Microsoft\.|StackTrace|BadHttpRequestException') "ProblemDetails $code without trace"
}
function Get-Api($path){Invoke-RestMethod -Uri "$base$path" -TimeoutSec 10}
function Wait-Api{
    for($i=0;$i-lt 60;$i++){try{if((Get-Api '/health').status-eq 'ok'){return}}catch{};Start-Sleep -Seconds 2}
    docker compose -p $project -f backend/compose.yml logs --tail 100 api
    throw 'API unavailable.'
}
Push-Location $root
try{
    docker compose -p $project -f backend/compose.yml up --build -d
    if($LASTEXITCODE-ne 0){throw 'Compose failed.'}
    Wait-Api
    Problem GET '/api/agenda?fecha=2026-12-16' $null 400 'ENTRADA_INVALIDA'
    Problem GET '/api/agenda?fecha=not-a-date&centroId=CEN-01' $null 400 'ENTRADA_INVALIDA'
    Problem GET '/api/agenda?fecha=2026-12-16&centroId=CEN-01&estado=inventado' $null 400 'ESTADO_INVALIDO'
    Problem POST '/api/citas/CIT-0001/transiciones' '{"destino":"inventado","version":1}' 400 'ESTADO_INVALIDO'
    Problem POST '/api/citas/CIT-0001/transiciones' '{"destino":"no_asistio","version":1}' 409 'TRANSICION_INVALIDA'
    Problem POST '/api/citas/CIT-0001/transiciones' '{' 400 'ENTRADA_INVALIDA'
    $r=Get-Api '/api/reportes/cupos?desde=2026-12-16&hasta=2026-12-18&centroId=CEN-01'
    $t=$r.citasPorEstado
    Check ($t.agendada-eq 38 -and $t.confirmada-eq 62 -and $t.llego-eq 0 -and $t.atendida-eq 39 -and $t.cancelada-eq 5 -and $t.no_asistio-eq 9) 'Report: six states match 153 original appointments'
    $r=Get-Api '/api/reportes/cupos?desde=2026-12-16&hasta=2026-12-18&centroId=CEN-01&especialidadCodigo=3'
    $sum=($r.citasPorEstado.PSObject.Properties.Value|Measure-Object -Sum).Sum
    Check ($sum-eq 45) 'Report: specialty filter applies to counts'
    $r=Get-Api '/api/reportes/cupos?desde=2026-12-16&hasta=2026-12-18&centroId=CEN-02'
    Check ($r.citasPorEstado.PSObject.Properties.Count-eq 6 -or @($r.citasPorEstado.PSObject.Properties).Count-eq 6) 'Report: six states even when empty'
    Check (($r.citasPorEstado.PSObject.Properties.Value|Measure-Object -Sum).Sum-eq 0) 'Report: empty center counts zero'
    $s=Request POST '/api/demo/escenarios/CA1'
    Check ($s.status-eq 200) 'Demo setup'
    $result=$s.raw|ConvertFrom-Json
    Check ($result.rutaSugerida-eq '/agenda?fecha=2026-12-17&centro=CEN-01&cita=CIT-0068') 'Scenario points directly to /agenda and preserves query parameters'
    Write-Host 'PASS: BE-05 integration regression (4 findings).' -ForegroundColor Green
}finally{
    $client.Dispose()
    docker compose -p $project -f backend/compose.yml down
    $env:MEDISLOT_API_PORT=$oldPort;$env:MEDISLOT_ALLOW_DEMO_RESET=$oldReset;$env:MEDISLOT_DB_NAME=$oldDb
    Pop-Location
}
