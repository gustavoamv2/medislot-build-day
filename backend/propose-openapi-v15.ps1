# PowerShell 7. Generate a candidate; never edit the canonical shared contract.
$ErrorActionPreference='Stop'
$api=Get-Content (Join-Path $PSScriptRoot '../contracts/openapi.yaml') -Raw | ConvertFrom-Json -AsHashtable
if($api.info.version -in @('1.2.0','1.3.0')){$api=& (Join-Path $PSScriptRoot 'propose-openapi-v14.ps1')|ConvertFrom-Json -AsHashtable}
if($api.info.version -ne '1.4.0'){throw 'Review contract changes before generating v1.5.'}
$api.info.version='1.5.0'
$api.components.schemas.OrigenCita.properties.tipo.enum=@('importada','recuperada','simulada')
$api.components.schemas.OrigenCita.properties.tipo.description='simulada: additional demonstration fixture, not imported from source CSV and no fabricated creator/date.'
$api.components.schemas.SesionUsuario.properties.centros.description='All centers authorized by the server for this user. The primary demo center is the first item. A secretary may have several; a physician has exactly one.'
$api.paths.'/api/catalogos'.get.description='In clinical mode, catalog of authorized centers and their professionals/boxes. Optional centroId narrows the catalog; unauthorized center returns 403. Physicians see only their own professional; management sees no individual professionals.'
$api.paths.'/api/secretarias'.get.description='In clinical mode, one row per authorized center for the same authenticated secretary (same id). Optional centroId narrows the rows. Legacy behavior unchanged.'
$api.paths.'/api/citas/buscar'.get.description='Clinical mode: explicit centroId selects one authorized center, otherwise the primary center. Physicians only their own appointments. Date bounds are inclusive in America/Santiago; no date bounds searches every day of the selected center.'
$optional=@{name='centroId';in='query';required=$false;schema=@{type='string'};description='Authorized center; 403 if unauthorized.'}
foreach($path in '/api/catalogos','/api/secretarias','/api/pacientes/{id}/resumen','/api/pacientes/{id}/asistencias'){
    $op=$api.paths[$path].get
    if(-not ($op.parameters|Where-Object {$_.name-eq 'centroId'})){$op.parameters=@($op.parameters)+@($optional)}
}
foreach($path in '/api/pacientes/{id}/resumen','/api/pacientes/{id}/asistencias'){
    $api.paths[$path].get.description='Administrative access requires a patient relationship within an authorized center. Without centroId, secretaries may access relationships in any authorized center; with centroId, only the selected center. Physicians retain their own care relationship restrictions.'
}
foreach($path in '/api/citas/{id}/transiciones','/api/cupos/{id}/ofertas','/api/ofertas/{id}/respuesta','/api/recordatorios/{citaId}'){
    if($api.paths.Contains($path)){
        $op=$api.paths[$path].post
        if($op){$op.description=($op.description+' In clinical mode the server derives the operational center from the stored resource and checks authorization; an explicit centroId must match. Actor identity always comes from the session.').Trim();if(-not ($op.parameters|Where-Object {$_.name-eq 'centroId'})){$op.parameters=@($op.parameters)+@($optional)}}
    }
}
$api|ConvertTo-Json -Depth 80
