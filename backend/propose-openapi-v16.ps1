# PowerShell 7; candidate only, never edits the canonical shared contract.
$ErrorActionPreference='Stop'
$api=Get-Content (Join-Path $PSScriptRoot '../contracts/openapi.yaml') -Raw|ConvertFrom-Json -AsHashtable
if($api.info.version -in @('1.2.0','1.3.0','1.4.0')){$api=& (Join-Path $PSScriptRoot 'propose-openapi-v15.ps1')|ConvertFrom-Json -AsHashtable}
if($api.info.version-ne '1.5.0'){throw 'Review contract changes before generating v1.6.'}
$api.info.version='1.6.0'
$schemas=$api.components.schemas
function SchemaRef($name){@{'$ref'="#/components/schemas/$name"}}
$schemas.ActorIdentidad.description='Technical ID persisted in the operational event, with current display name and role resolved from the identity catalog. Null when unavailable. rol is additive for compatibility with pre-BE-20 idempotency receipts.'
$schemas.ActorIdentidad.properties.nombreCompleto=@{type=@('string','null')}
$schemas.ActorIdentidad.properties.rol=@{oneOf=@((SchemaRef 'RolClinico'),@{type='null'})}
$schemas.EventoEstadoCita=@{type='object';additionalProperties=$false;required=@('id','desde','hacia','ocurridaEn','actor','correlationId');properties=[ordered]@{
    id=@{type='string'};desde=@{type='string';enum=@('creada','agendada','confirmada','llego','atendida','cancelada','no_asistio')}
    hacia=SchemaRef 'EstadoCita';ocurridaEn=@{type='string';format='date-time'};actor=SchemaRef 'ActorIdentidad';correlationId=@{type='string'}
}}
$schemas.Cita.properties.historialEstados=@{type='array';items=SchemaRef 'EventoEstadoCita';description='Persisted appointment events only, in state-transition sequence. Empty for an imported or simulated appointment without recorded operations; absent in legacy or pre-BE-20 replay.'}
$schemas.Oferta.properties.actor=SchemaRef 'ActorIdentidad'
$schemas.Oferta.properties.actorRespuesta=SchemaRef 'ActorIdentidad'
$schemas.Cupo.properties.liberadoPor=SchemaRef 'ActorIdentidad'
$schemas.AtencionRegistrada.properties.actor=SchemaRef 'ActorIdentidad'
$schemas.Recordatorio.properties.actor=SchemaRef 'ActorIdentidad'
$api|ConvertTo-Json -Depth 80
