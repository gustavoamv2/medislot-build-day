param([string]$ContractPath=(Join-Path $PSScriptRoot '../contracts/openapi.yaml'))
$ErrorActionPreference='Stop'
# Additive FE-09 / BE-11 contract. PowerShell 7; does not modify frontend source.
$doc=Get-Content -LiteralPath $ContractPath -Raw -Encoding utf8|ConvertFrom-Json -AsHashtable -Depth 100
if($doc.info.version-ne '1.1.0'){throw 'Expected OpenAPI 1.1.0.'}
function Ref([string]$name){[ordered]@{'$ref'="#/components/schemas/$name"}}
function Str([string]$format=''){$s=[ordered]@{type='string'};if($format){$s.format=$format};$s}
function Nullable($schema){[ordered]@{oneOf=@($schema,[ordered]@{type='null'})}}
function Obj($properties){[ordered]@{type='object';properties=$properties;required=@($properties.Keys);additionalProperties=$false}}
function Param([string]$name,[string]$location,$schema){[ordered]@{name=$name;in=$location;required=$true;schema=$schema}}
function Problem([string]$description){[ordered]@{description=$description;content=[ordered]@{'application/problem+json'=[ordered]@{schema=(Ref ProblemDetails)}}}}
function Text([int]$max){[ordered]@{type='string';minLength=1;maxLength=$max}}
$schemas=$doc.components.schemas
$schemas.AtencionRegistrada=Obj ([ordered]@{citaId=(Str);profesionalId=(Str);profesionalNombre=(Str);actorId=(Str);registradaEn=(Str 'date-time');motivo=(Str);hallazgos=(Str);resultado=(Str);observaciones=(Nullable (Str));datosFicticios=[ordered]@{type='boolean';const=$true};fuente=[ordered]@{type='string';const='simulada'}})
$schemas.EstadoAtencion=Obj ([ordered]@{citaId=(Str);pacienteId=(Str);estado=(Ref EstadoCita);version=[ordered]@{type='integer';minimum=1};puedeRegistrar=[ordered]@{type='boolean'};atencion=(Nullable (Ref AtencionRegistrada))})
$schemas.RegistroAtencion=Obj ([ordered]@{version=[ordered]@{type='integer';minimum=1};motivo=(Text 1000);hallazgos=(Text 4000);resultado=(Text 2000);observaciones=(Nullable ([ordered]@{type='string';maxLength=2000}))})
$schemas.RegistroAtencion.required=@('version','motivo','hallazgos','resultado')
$schemas.FichaClinicaDemo.properties.visitasRegistradas=[ordered]@{type='array';items=(Ref AtencionRegistrada);description='Notas finales ficticias registradas en MediSlot. Campo agregado en BE-11; ausente en servidores anteriores.'}
$pathParam=Param 'id' 'path' (Str)
$csrf=Param 'X-MediSlot-CSRF' 'header' ([ordered]@{type='string';enum=@('1')})
$idempotency=Param 'Idempotency-Key' 'header' ([ordered]@{type='string';minLength=1;maxLength=128})
function Responses {
    [ordered]@{'200'=[ordered]@{description='Estado de la cita y nota final, si existe';content=[ordered]@{'application/json'=[ordered]@{schema=(Ref EstadoAtencion)}}};'400'=(Problem 'Entrada inválida');'401'=(Problem 'Sesión requerida');'403'=(Problem 'Cita ajena, rol no autorizado o falta de CSRF');'404'=(Problem 'Modo clínico no habilitado');'409'=(Problem 'Conflicto de versión, estado o atención finalizada')}
}
$get=[ordered]@{operationId='obtenerEstadoAtencion';description='Solo médico de la cita y centro; la nota final es de solo lectura. Puede registrar si el estado es llego y no existe nota.';parameters=@($pathParam);security=@([ordered]@{DemoSession=@()});'x-clinical-roles'=@('medico');responses=(Responses)}
$post=[ordered]@{operationId='registrarAtencion';description='Solo médico asignado: guarda una nota ficticia final y la transición llego -> atendida en una única transacción. Reintento idéntico conserva la nota; no sobrescribir.';parameters=@($pathParam,$csrf,$idempotency);security=@([ordered]@{DemoSession=@()});'x-clinical-roles'=@('medico');responses=(Responses);requestBody=[ordered]@{required=$true;content=[ordered]@{'application/json'=[ordered]@{schema=(Ref RegistroAtencion)}}}}
$doc.paths['/api/citas/{id}/atencion']=[ordered]@{get=$get;post=$post}
$doc.paths['/api/citas/{id}/transiciones'].post.description+=' En modo clínico, secretaría no puede cerrar atendida: el médico debe usar POST /api/citas/{id}/atencion. En legacy se conservan las reglas originales.'
$doc.info.version='1.2.0';$doc.info.description+=' BE-11 agrega registro de atención médica de demostración, idempotente y auditado; no es ficha clínica productiva ni prescripción.'
$ids=@(foreach($path in $doc.paths.Values){foreach($op in $path.Values){$op.operationId}})
if($ids.Count-ne @($ids|Sort-Object -Unique).Count){throw 'Duplicate operationId.'}
$json=$doc|ConvertTo-Json -Depth 100
foreach($r in [regex]::Matches($json,'#/components/schemas/([A-Za-z0-9_]+)')){if(-not $schemas.Contains($r.Groups[1].Value)){throw "Unresolved schema $($r.Groups[1].Value)"}}
[System.IO.File]::WriteAllText((Resolve-Path -LiteralPath $ContractPath).Path,$json+"`n",[System.Text.UTF8Encoding]::new($false))
Write-Host "PASS: OpenAPI $($doc.info.version) | $($doc.paths.Count) paths | $($ids.Count) operations | $($schemas.Count) schemas."
