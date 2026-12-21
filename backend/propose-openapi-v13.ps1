# PowerShell 7. Emits a proposal on stdout and leaves the shared contract unchanged.
$ErrorActionPreference='Stop'
$api=Get-Content (Join-Path $PSScriptRoot '../contracts/openapi.yaml') -Raw | ConvertFrom-Json -AsHashtable
if($api.info.version -ne '1.2.0'){throw 'Review contract changes before regenerating.'}
$api.info.version='1.3.0'
$schemas=$api.components.schemas
function SchemaRef($name){@{'$ref'="#/components/schemas/$name"}}
function StrictObject($properties){@{type='object';additionalProperties=$false;properties=$properties;required=@($properties.Keys)}}
function QueryField($name,$schema){@{name=$name;in='query';required=($name -eq 'q');schema=$schema}}
$text=@{type='string'}
$instant=@{type='string';format='date-time'}
$date=@{type='string';format='date'}
$schemas.CitaBusqueda=StrictObject ([ordered]@{
    id=$text;pacienteId=$text;pacienteNombreCompleto=@{type=@('string','null')}
    inicio=$instant;fin=$instant;estado=SchemaRef EstadoCita
    profesional=SchemaRef ProfesionalIdentidad
    especialidad=SchemaRef Especialidad
    centro=StrictObject ([ordered]@{id=$text;nombre=$text})
})
$schemas.PaginaCitas=StrictObject ([ordered]@{
    pagina=@{type='integer';minimum=1};tamanoPagina=@{type='integer';minimum=1;maximum=100}
    total=@{type='integer';minimum=0};citas=@{type='array';items=SchemaRef CitaBusqueda}
})
foreach($name in 'EstadoAtencion','AtencionRegistrada'){
    $schemas[$name].properties.especialidad=SchemaRef Especialidad
    $schemas[$name].required+=@('especialidad')
}
$schemas.Agenda.properties.totales.description='Totales del día con todos los filtros salvo estado.'
$schemas.Catalogos.properties.profesionales.description='En modo clínico, secretaria ve su centro, médico solo su PROF y jefatura recibe una lista vacía.'
$responses=[ordered]@{'200'=@{description='Resultados en orden de inicio e identificador';content=@{'application/json'=@{schema=SchemaRef PaginaCitas}}}}
foreach($code in '400','401','403','404'){$responses[$code]=$api.paths.'/api/agenda'.get.responses[$code]}
$api.paths.'/api/citas/buscar'=@{get=@{
    operationId='buscarCitas';summary='Buscar por PAC parcial o nombre sin distinguir mayúsculas ni tildes'
    description='Solo modo clínico. Secretaria del centro o médico titular. Fechas inclusivas en America/Santiago. Sin fechas busca en toda la agenda autorizada.'
    security=@(@{DemoSession=@()});responses=$responses
    parameters=@(
        QueryField q @{type='string';minLength=1;maxLength=120;description='Debe contener una letra o dígito'}
        QueryField centroId $text
        QueryField profesionalId $text
        QueryField estado (SchemaRef EstadoCita)
        QueryField fechaDesde $date
        QueryField fechaHasta $date
        QueryField pagina @{type='integer';minimum=1;default=1}
        QueryField tamanoPagina @{type='integer';minimum=1;maximum=100;default=20}
    )
}}
$api | ConvertTo-Json -Depth 80
