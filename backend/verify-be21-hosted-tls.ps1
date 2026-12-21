param([string]$ValidatedImage='medislot-be07-63e32db4-api:latest',[switch]$IncludeFrontend)
$ErrorActionPreference='Stop'
$compose=(Resolve-Path (Join-Path $PSScriptRoot 'compose.be21-hosted.yml')).Path
$project="medislot-be21-hosted-$([guid]::NewGuid().ToString('N').Substring(0,8))"
$base='http://127.0.0.1:5092'
$names=@('MEDISLOT_BE21_IMAGE','MEDISLOT_BE21_DB_PASSWORD','MEDISLOT_BE21_AUTH_PASSWORD')
$saved=@{};foreach($name in $names){$saved[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$started=$false;$client=$null
function Check($condition,[string]$message){if(!$condition){throw "FAIL: $message"};Write-Host "PASS: $message" -ForegroundColor Green}
function RequestHosted([string]$method,[string]$path,$body=$null,[string]$cookie='',[bool]$csrf=$true){
    $r=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::new($method),"$base$path")
    try{
        # Render terminates TLS at its edge; local Docker smoke uses loopback
        # HTTP and explicitly sends the issued Secure cookie only in this test.
        if($cookie){$null=$r.Headers.TryAddWithoutValidation('Cookie',$cookie)}
        if($csrf){$r.Headers.Add('X-MediSlot-CSRF','1')}
        if($null-ne $body){$r.Content=[System.Net.Http.StringContent]::new(($body|ConvertTo-Json -Compress),[Text.Encoding]::UTF8,'application/json')}
        $res=$client.SendAsync($r).Result
        try{
            $raw=$res.Content.ReadAsStringAsync().Result;$json=$null
            if($raw){try{$json=$raw|ConvertFrom-Json -ErrorAction Stop}catch{}}
            $cookieHeader=if($res.Headers.Contains('Set-Cookie')){@($res.Headers.GetValues('Set-Cookie')) -join ';'}else{''}
            $robots=if($res.Headers.Contains('X-Robots-Tag')){@($res.Headers.GetValues('X-Robots-Tag')) -join ','}else{''}
            return [pscustomobject]@{status=[int]$res.StatusCode;body=$json;cookieHeader=$cookieHeader;robots=$robots}
        }finally{$res.Dispose()}
    }finally{$r.Dispose()}
}
try{
    docker image inspect $ValidatedImage --format '{{.Id}}'|Out-Null;if($LASTEXITCODE-ne 0){throw 'Missing locally validated API image.'}
    $env:MEDISLOT_BE21_IMAGE=$ValidatedImage;$env:MEDISLOT_BE21_DB_PASSWORD=[guid]::NewGuid().ToString('N');$env:MEDISLOT_BE21_AUTH_PASSWORD=[guid]::NewGuid().ToString('N')
    $started=$true
    docker compose -p $project -f $compose up -d --no-build --pull never
    if($LASTEXITCODE-ne 0){throw 'Hosted TLS smoke compose failed.'}
    $ready=$false;for($i=0;$i-lt 70;$i++){try{if((Invoke-RestMethod -Uri "$base/health" -TimeoutSec 2).status-eq 'ok'){$ready=$true;break}}catch{};Start-Sleep 2}
    if(!$ready){docker compose -p $project -f $compose logs --tail 60 api;throw 'Hosted TLS API unavailable.'}
    Add-Type -AssemblyName System.Net.Http
    $handler=[System.Net.Http.HttpClientHandler]::new();$handler.UseCookies=$false;$handler.AllowAutoRedirect=$false
    $client=[System.Net.Http.HttpClient]::new($handler);$client.Timeout=[TimeSpan]::FromSeconds(30)
    $health=RequestHosted GET '/health'
    Check ($health.status-eq 200 -and $health.robots-match 'noindex') 'Hosted-mode startup, migrations, health and anti-index header'
    if($IncludeFrontend){
        # The full hosted image serves Angular and API from the same origin.
        # Only use the fixed loopback base; do not follow a remote script URL.
        $loginPage=Invoke-WebRequest -Uri "$base/login" -UseBasicParsing -TimeoutSec 10
        $deepPage=Invoke-WebRequest -Uri "$base/mi-agenda" -UseBasicParsing -TimeoutSec 10
        Check ($loginPage.StatusCode-eq 200 -and $deepPage.StatusCode-eq 200 -and
            $loginPage.Content-match '<app-root[\s>]' -and $deepPage.Content-match '<app-root[\s>]' -and
            $loginPage.Content-match '<title>MediSlot</title>' -and
            $loginPage.Content-eq $deepPage.Content) 'Hosted Angular SPA and deep link'
        $main=[regex]::Match($loginPage.Content,'<script\b[^>]*\bsrc="(main-[A-Za-z0-9]+\.js)"')
        Check ($main.Success) 'Hosted index references hashed production entry point'
        $asset=Invoke-WebRequest -Uri "$base/$($main.Groups[1].Value)" -UseBasicParsing -TimeoutSec 10
        $assetText=if($asset.Content -is [byte[]]){[Text.Encoding]::UTF8.GetString($asset.Content)}else{[string]$asset.Content}
        Check ($asset.StatusCode-eq 200 -and ($asset.Headers['Content-Type'] -join ';')-match 'javascript' -and
            $assetText.Length-gt 0 -and $assetText-notmatch 'MOCK_NO_IMPLEMENTADO') 'Hosted production JavaScript asset on same origin'
    }
    Check ((RequestHosted GET '/api/agenda?fecha=2026-12-16&centroId=CEN-01').status-eq 401) 'Hosted protected agenda rejects anonymous requests'
    $credentials=@{usuario='secretaria.demo';contrasena=$env:MEDISLOT_BE21_AUTH_PASSWORD}
    Check ((RequestHosted POST '/api/auth/login' $credentials '' $false).status-eq 403) 'Hosted login requires CSRF'
    $login=RequestHosted POST '/api/auth/login' $credentials
    Check ($login.status-eq 200 -and $login.body.centros.Count-eq 2 -and $login.cookieHeader-match '(?i);\s*secure(?:;|$)' -and
        $login.cookieHeader-match '(?i);\s*httponly(?:;|$)' -and $login.cookieHeader-match '(?i);\s*samesite=strict(?:;|$)') 'Hosted cookie Secure, HttpOnly, SameSite=Strict and multicenter session'
    $cookie=($login.cookieHeader -split ';',2)[0]
    $second=RequestHosted GET '/api/agenda?fecha=2026-12-16&centroId=CEN-02' $null $cookie
    Check ($second.status-eq 200 -and $second.body.citas.Count-eq 4) 'Hosted API returns second-center demo agenda'
    Check ((RequestHosted POST '/api/demo/reiniciar' $null $cookie).status-eq 403 -and (RequestHosted GET '/api/demo/escenarios' $null $cookie).status-eq 403) 'Hosted reset and scenarios remain disabled'
    $query=@'
SELECT count(*) FILTER (WHERE s.ssl) || ',' || count(*) FILTER (WHERE NOT s.ssl)
FROM pg_stat_ssl s JOIN pg_stat_activity a USING(pid)
WHERE a.datname='medislot_hosted_smoke' AND a.client_addr IS NOT NULL AND a.backend_type='client backend';
'@
    $ssl=$query|docker compose -p $project -f $compose exec -T db psql -v ON_ERROR_STOP=1 -U medislot -d medislot_hosted_smoke -t -A
    Check ($LASTEXITCODE-eq 0 -and ($ssl|Out-String).Trim()-match '^[1-9][0-9]*,0$') 'PostgreSQL confirms active encrypted client connections and zero unencrypted'
    Check ((RequestHosted POST '/api/auth/logout' $null $cookie).status-eq 204 -and (RequestHosted GET '/api/auth/me' $null $cookie).status-eq 401) 'Hosted logout revokes session'
    if($IncludeFrontend){
        Write-Host 'PASS: Candidate hosted image serves production Angular and clinical API with PostgreSQL TLS (local HTTP; not a Render deployment or browser E2E).' -ForegroundColor Green
    }else{
        Write-Host 'PASS: BE-21 local hosted-mode API and PostgreSQL TLS smoke (not a Render deployment or frontend build).' -ForegroundColor Green
    }
}finally{
    if($client){$client.Dispose()}
    if($started){docker compose -p $project -f $compose down}
    foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$saved[$name],'Process')}
}
