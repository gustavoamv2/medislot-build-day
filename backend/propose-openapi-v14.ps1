# PowerShell 7. Proposal only; never overwrites the shared contract.
$ErrorActionPreference='Stop'
$api=Get-Content (Join-Path $PSScriptRoot '../contracts/openapi.yaml') -Raw | ConvertFrom-Json -AsHashtable
if($api.info.version -eq '1.2.0'){$api=& (Join-Path $PSScriptRoot 'propose-openapi-v13.ps1')|ConvertFrom-Json -AsHashtable}
if($api.info.version -ne '1.3.0'){throw 'Review contract changes before generating v1.4.'}
$api.info.version='1.4.0'
$schemas=$api.components.schemas
function SchemaRef($name){@{'$ref'="#/components/schemas/$name"}}
function StrictObject($properties){@{type='object';additionalProperties=$false;properties=$properties;required=@($properties.Keys)}}
function ResponseFor($schema,$description){@{description=$description;content=@{'application/json'=@{schema=SchemaRef $schema}}}}
function AddErrors($responses){foreach($code in '400','401','403','404'){$responses[$code]=$api.paths.'/api/agenda'.get.responses[$code]};$responses}
$text=@{type='string'}
$instant=@{type='string';format='date-time'}
$nullableInstant=@{type=@('string','null');format='date-time'}
$integer=@{type='integer';minimum=0}
$boolean=@{type='boolean'}
$schemas.CitaNotificacion=StrictObject ([ordered]@{
    pacienteId=$text;pacienteNombreCompleto=@{type=@('string','null')};inicio=$instant;fin=$instant
    estado=SchemaRef EstadoCita;boxId=$text;centro=StrictObject ([ordered]@{id=$text;nombre=$text});especialidad=SchemaRef Especialidad
})
$schemas.NotificacionMedica=StrictObject ([ordered]@{
    id=$text;tipo=@{type='string';enum=@('cita_creada','cita_recuperada','cita_reasignada','cita_actualizada','cita_cancelada')}
    profesionalId=$text;citaId=$text;creadaEn=$instant;leida=$boolean;leidaEn=$nullableInstant;estadoEvento=SchemaRef EstadoCita
    cita=SchemaRef CitaNotificacion
})
$schemas.PaginaNotificaciones=StrictObject ([ordered]@{
    pagina=@{type='integer';minimum=1};tamanoPagina=@{type='integer';minimum=1;maximum=100}
    total=$integer;notificaciones=@{type='array';items=SchemaRef NotificacionMedica}
})
$schemas.ResumenNotificaciones=StrictObject ([ordered]@{total=$integer;noLeidas=$integer})
$schemas.LecturaNotificacion=StrictObject ([ordered]@{id=$text;leida=@{type='boolean';const=$true};leidaEn=$instant})
$security=@(@{DemoSession=@()})
$api.paths.'/api/notificaciones'=@{get=@{
    operationId='listarNotificacionesMedicas';summary='Notificaciones persistentes del medico de la sesion'
    description='Orden descendente por fecha de creacion, luego id. No expone contactos ni ficha clinica. soloNoLeidas filtra lista y total; el resumen conserva todos los estados de lectura.'
    security=$security;'x-clinical-roles'=@('medico')
    parameters=@(
        @{name='soloNoLeidas';in='query';required=$false;schema=@{type='boolean';default=$false}}
        @{name='pagina';in='query';required=$false;schema=@{type='integer';minimum=1;default=1}}
        @{name='tamanoPagina';in='query';required=$false;schema=@{type='integer';minimum=1;maximum=100;default=20}}
    )
    responses=(AddErrors ([ordered]@{'200'=ResponseFor PaginaNotificaciones 'Pagina de notificaciones del profesional'}))
}}
$api.paths.'/api/notificaciones/resumen'=@{get=@{
    operationId='resumenNotificacionesMedicas';summary='Contador de avisos totales y sin leer'
    security=$security;'x-clinical-roles'=@('medico')
    responses=(AddErrors ([ordered]@{'200'=ResponseFor ResumenNotificaciones 'Conteos del profesional autenticado'}))
}}
$api.paths.'/api/notificaciones/{id}/leer'=@{patch=@{
    operationId='marcarNotificacionLeida';summary='Marcar aviso como leido de forma idempotente'
    description='Solo propietario de la notificacion. 404 tanto para aviso inexistente como ajeno. No requiere body ni idempotency key.'
    security=$security;'x-clinical-roles'=@('medico')
    parameters=@(
        @{name='id';in='path';required=$true;schema=$text}
        @{name='X-MediSlot-CSRF';in='header';required=$true;schema=@{type='string';enum=@('1')}}
    )
    responses=(AddErrors ([ordered]@{'200'=ResponseFor LecturaNotificacion 'Estado de lectura persistido'}))
}}
$api|ConvertTo-Json -Depth 80
