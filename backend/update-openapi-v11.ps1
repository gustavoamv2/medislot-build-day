param([string]$ContractPath=(Join-Path $PSScriptRoot '../contracts/openapi.yaml'))
$ErrorActionPreference='Stop'
# One-time migration of the approved JSON-serialized OpenAPI 1.0.1 to the tested clinical API.
# Requires PowerShell 7. Existing operation IDs, required response fields and business rules are retained.
$doc=Get-Content -LiteralPath $ContractPath -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable -Depth 100
if($doc.info.version-ne '1.0.1'){throw 'Expected original OpenAPI contract version 1.0.1.'}
function Ref([string]$name){[ordered]@{'$ref'="#/components/schemas/$name"}}
function Str([string]$format=''){$s=[ordered]@{type='string'};if($format){$s.format=$format};$s}
function Nullable($schema){[ordered]@{oneOf=@($schema,[ordered]@{type='null'})}}
function Arr($schema){[ordered]@{type='array';items=$schema}}
function Obj($properties){[ordered]@{type='object';properties=$properties;required=@($properties.Keys);additionalProperties=$false}}
function EnumStr([string[]]$values){[ordered]@{type='string';enum=$values}}
function Param([string]$name,[string]$location,$schema,[bool]$required=$true){[ordered]@{name=$name;in=$location;required=$required;schema=$schema}}
function JsonResponse($schema,[string]$description='Operación exitosa'){
    [ordered]@{description=$description;content=[ordered]@{'application/json'=[ordered]@{schema=$schema}}}
}
function Problem([string]$description){[ordered]@{description=$description;content=[ordered]@{'application/problem+json'=[ordered]@{schema=(Ref ProblemDetails)}}}}
function Operation([string]$id,[string]$description,$schema,[array]$parameters=@(),[array]$roles=@()){
    [ordered]@{operationId=$id;description=$description;parameters=$parameters;security=@([ordered]@{DemoSession=@()});'x-clinical-roles'=$roles;
        responses=[ordered]@{'200'=(JsonResponse $schema);'400'=(Problem 'Entrada inválida');'401'=(Problem 'Sesión requerida o credenciales inválidas');'403'=(Problem 'Acceso denegado o protección CSRF');'404'=(Problem 'Recurso no encontrado o modo clínico deshabilitado')}}
}
$doc.info.version='1.1.0'
$doc.info.description='MediSlot Clinical Demo: datos 100 % ficticios. Modo clínico local (5088): cookie HTTP-only, sesión obligatoria salvo login/health, X-MediSlot-CSRF: 1 en mutaciones, permisos por rol y centro. Modo legacy local (5083) solo para regresión del desafío: actor X-Usuario-Id en mutaciones, sin acceso a perfiles ni ficha. Los campos nuevos son opcionales cuando se conservan respuestas legacy. R1–R7 y CA1–CA5 siguen siendo autoridad del backend. Instantes ISO 8601 con offset; zona America/Santiago.'
$doc.components.securitySchemes=[ordered]@{DemoSession=[ordered]@{type='apiKey';in='cookie';name='medislot_session';description='Sesión opaca HTTP-only, SameSite Strict, expira en 8 horas reales. Solo modo clínico de demostración. No almacenar tokens en cliente.'}}
$doc.security=@([ordered]@{DemoSession=@()})
foreach($path in @($doc.paths.Keys)){
    foreach($method in @($doc.paths[$path].Keys)){
        $op=$doc.paths[$path][$method]
        if($method-notin @('get','post','put','patch','delete')){continue}
        if($path-eq '/health'){$op.security=@();continue}
        $op.security=@([ordered]@{DemoSession=@()},[ordered]@{})
        $op['x-legacy-local-only']=$true
        $op.responses['401']=Problem 'Sesión requerida en modo clínico'
        $op.responses['403']=Problem 'Rol o centro no autorizado; protección CSRF'
        foreach($p in $op.parameters){if($p.name-eq 'X-Usuario-Id'){$p.required=$false;$p.description='Requerido únicamente en modo legacy; ignorado como autoridad de identidad en modo clínico.'}}
        if($method-eq 'post'){$op.parameters=@($op.parameters)+@((Param 'X-MediSlot-CSRF' 'header' (EnumStr @('1')) $false));$op.parameters[-1].description='Obligatorio en modo clínico; no requerido en modo legacy.'}
        $op['x-clinical-roles']=switch -Wildcard ($path){
            '/api/agenda' {@('secretaria','medico');break}
            '/api/reportes/cupos' {@('jefatura');break}
            '/api/ofertas' {@('secretaria','jefatura');break}
            '/api/cupos/*/ofertas' {if($method-eq 'get'){@('secretaria','jefatura')}else{@('secretaria')};break}
            '/api/demo/*' {@('secretaria');break}
            '/api/catalogos' {@('secretaria','medico','jefatura');break}
            '/api/sistema/reloj' {@('secretaria','medico','jefatura');break}
            default {@('secretaria')}
        }
        # PowerShell unwraps one-element switch results; the vendor extension is always an array.
        $op['x-clinical-roles']=@($op['x-clinical-roles'])
        if($path-like '/api/demo/*'){$op['x-clinical-permission']='demo:reset'}
    }
}
$schemas=$doc.components.schemas
$schemas.PacienteIdentidad=Obj ([ordered]@{pacienteId=(Str);nombres=(Nullable (Str));apellidoPaterno=(Nullable (Str));apellidoMaterno=(Nullable (Str));nombreCompleto=(Nullable (Str));edad=(Nullable ([ordered]@{type='integer'}))})
$schemas.ProfesionalIdentidad=Obj ([ordered]@{profesionalId=(Str);nombreCompleto=(Nullable (Str))})
$schemas.ActorIdentidad=Obj ([ordered]@{usuarioId=(Str);nombreCompleto=(Str)})
$schemas.OrigenCita=Obj ([ordered]@{tipo=(EnumStr @('importada','recuperada'));creadaEn=(Nullable (Str 'date-time'));creadaPor=(Nullable (Ref ActorIdentidad))})
$schemas.Cita.properties.paciente=Ref PacienteIdentidad
$schemas.Cita.properties.profesional=Ref ProfesionalIdentidad
$schemas.Cita.properties.origen=Ref OrigenCita
$schemas.Oferta.properties.paciente=Ref PacienteIdentidad
$schemas.Candidato.properties.paciente=Ref PacienteIdentidad
$schemas.Profesional.properties.nombreCompleto=Str
$schemas.RolClinico=EnumStr @('secretaria','medico','jefatura')
$schemas.CentroSesion=Obj ([ordered]@{id=(Str);nombre=(Str)})
$schemas.SesionUsuario=Obj ([ordered]@{usuarioId=(Str);nombreCompleto=(Str);rol=(Ref RolClinico);centros=(Arr (Ref CentroSesion));profesionalId=(Nullable (Str));permisos=(Arr (Str))})
$schemas.LoginRequest=Obj ([ordered]@{usuario=[ordered]@{type='string';maxLength=128};contrasena=[ordered]@{type='string';format='password';maxLength=256}})
$schemas.PacienteEnEspera=Obj ([ordered]@{pacienteId=(Str);prioridad=(EnumStr @('Alta','Media','Baja'));fechaIngreso=(Str date);centroId=(Str);especialidad=(Ref Especialidad);paciente=(Nullable (Ref PacienteIdentidad))})
$schemas.ListaEspera=Obj ([ordered]@{centroId=(Str);pacientes=(Arr (Ref PacienteEnEspera))})
$schemas.ContactoPaciente=Obj ([ordered]@{telefono=(Nullable (Str));correo=(Nullable (Str));preferencia=(Nullable (Str))})
$summary=[ordered]@{}
foreach($key in $schemas.PacienteIdentidad.properties.Keys){$summary[$key]=$schemas.PacienteIdentidad.properties[$key]}
$summary.fechaNacimiento=Nullable (Str date);$summary.identificadorFicha=Str;$summary.tipoIdentificadorCodigo=Nullable (Str);$summary.contacto=Nullable (Ref ContactoPaciente);$summary.comuna=Nullable (Str);$summary.prevision=Nullable (Str);$summary.datosFicticios=[ordered]@{type='boolean';const=$true}
$schemas.PacienteResumen=Obj $summary
$schemas.AsistenciaOriginal=Obj ([ordered]@{fecha=(Str date);estado=(EnumStr @('asistio','no_asistio','cancelada'));fuente=[ordered]@{type='string';const='original'}})
$schemas.HistorialAsistencia=Obj ([ordered]@{pacienteId=(Str);asistencias=(Arr (Ref AsistenciaOriginal))})
$schemas.ObservacionClinica=Obj ([ordered]@{descripcion=(Str);fecha=(Nullable (Str date));fuente=[ordered]@{type='string';const='simulada'}})
$schemas.AtencionClinica=Obj ([ordered]@{id=(Str);fecha=(Str date);profesionalNombre=(Nullable (Str));especialidad=(Nullable (Str));resumen=(Nullable (Str));fuente=[ordered]@{type='string';const='simulada'}})
$schemas.ResultadoClinico=Obj ([ordered]@{nombre=(Str);valor=(Nullable (Str));unidad=(Nullable (Str));fecha=(Str date);fuente=[ordered]@{type='string';const='simulada'}})
$schemas.FichaClinicaDemo=Obj ([ordered]@{paciente=(Ref PacienteIdentidad);datosFicticios=[ordered]@{type='boolean';const=$true};resumen=(Nullable (Str));antecedentes=(Arr (Ref ObservacionClinica));alergias=(Arr (Ref ObservacionClinica));medicamentosRegistrados=(Arr (Ref ObservacionClinica));atenciones=(Arr (Ref AtencionClinica));resultados=(Arr (Ref ResultadoClinico))})
$csrf=Param 'X-MediSlot-CSRF' header (EnumStr @('1'))
$login=Operation 'login' 'Inicia sesión y emite cookie HTTP-only. No retorna token en JSON.' (Ref SesionUsuario) @($csrf) @()
$login.security=@();$login.requestBody=[ordered]@{required=$true;content=[ordered]@{'application/json'=[ordered]@{schema=(Ref LoginRequest)}}};$login.responses['429']=Problem 'Demasiados intentos de acceso'
$login.responses['200'].headers=[ordered]@{'Set-Cookie'=[ordered]@{description='Cookie de sesión HTTP-only';schema=(Str)}}
$doc.paths['/api/auth/login']=[ordered]@{post=$login}
$doc.paths['/api/auth/me']=[ordered]@{get=(Operation 'obtenerSesion' 'Obtiene usuario autenticado y permisos.' (Ref SesionUsuario) @() @('secretaria','medico','jefatura'))}
$logout=Operation 'logout' 'Invalida sesión de servidor y elimina cookie.' (Ref SesionUsuario) @($csrf) @('secretaria','medico','jefatura')
$logout.responses.Remove('200');$logout.responses['204']=[ordered]@{description='Sesión cerrada sin cuerpo'}
$doc.paths['/api/auth/logout']=[ordered]@{post=$logout}
$waiting=Operation 'obtenerListaEspera' 'Lista activa ordenada por prioridad clínica, antigüedad e ID; centro obligatorio. Identidad mínima solo en modo clínico.' (Ref ListaEspera) @((Param centroId query (Str))) @('secretaria')
$waiting.security=@([ordered]@{DemoSession=@()},[ordered]@{});$waiting['x-legacy-local-only']=$true
$doc.paths['/api/lista-espera']=[ordered]@{get=$waiting}
$doc.paths['/api/medicos/me/agenda']=[ordered]@{get=(Operation 'obtenerMiAgendaMedica' 'Agenda exclusiva del profesional de sesión; nunca permite solicitar otro profesional.' (Ref Agenda) $doc.paths['/api/agenda'].get.parameters @('medico'))}
$idParams=@((Param id path (Str)))
$doc.paths['/api/pacientes/{id}/resumen']=[ordered]@{get=(Operation 'obtenerPacienteResumen' 'Perfil administrativo; secretaría en su centro o médico con relación asistencial.' (Ref PacienteResumen) $idParams @('secretaria','medico'))}
$doc.paths['/api/pacientes/{id}/asistencias']=[ordered]@{get=(Operation 'obtenerPacienteAsistencias' 'Historial original de asistencia separado de datos clínicos simulados.' (Ref HistorialAsistencia) $idParams @('secretaria','medico'))}
$doc.paths['/api/pacientes/{id}/ficha']=[ordered]@{get=(Operation 'obtenerFichaClinicaDemo' 'Solo médico con relación asistencial; acceso auditado; datos ficticios; solo lectura.' (Ref FichaClinicaDemo) $idParams @('medico'))}
# Verify before writing: unique operations and resolvable local schema references.
$ids=@(foreach($path in $doc.paths.Values){foreach($op in $path.Values){$op.operationId}})
if($ids.Count-ne @($ids|Sort-Object -Unique).Count){throw 'Duplicate operationId.'}
$json=$doc|ConvertTo-Json -Depth 100
$refs=[regex]::Matches($json,'#/components/schemas/([A-Za-z0-9_]+)')
foreach($r in $refs){if(-not $schemas.Contains($r.Groups[1].Value)){throw "Unresolved schema $($r.Groups[1].Value)"}}
[System.IO.File]::WriteAllText((Resolve-Path -LiteralPath $ContractPath).Path,$json+"`n",[System.Text.UTF8Encoding]::new($false))
Write-Host "PASS: OpenAPI $($doc.info.version) | $($doc.paths.Count) paths | $($ids.Count) operations | $($schemas.Count) schemas."
