# BE-06/07 — Handoff de implementación clínica (18-12-2026)

Estado: BE-06 y BE-07 fueron compilados y validados por Gustavo en PostgreSQL aislado; BE-07/08/09 volvieron a compilar y aprobaron las 34 comprobaciones integradas. Gustavo ejecutó `verify-be10-regression.ps1` con éxito: `PASS: BE-10 complete backend regression; CA1-CA5, concurrency, accounting and authenticated clinical workflow.` El 18-12-2026, se observaron los commits FE-06 `a328457` y FE-07 `4fd19ee`; pendiente evidencia de aceptación FE-08 con la API clínica. El contrato OpenAPI compartido fue aprobado por Gustavo y actualizado a v1.1.0 en `contracts/openapi.yaml`; esta nota describe el uso de sus rutas y el estado de pruebas.

## Entornos

- `backend/start-demo.ps1`: conserva la API original, puerto 5083. Es modo legacy explícito local, no autentica, no habilita ficha clínica ni sesión.
- `backend/start-clinical-demo.ps1`: puerto 5088, proyecto aislado `medislot-clinical`, modo clínico y sesión obligatoria. Primero configurar `MEDISLOT_DEMO_PASSWORD` con una contraseña exclusivamente de prueba de 12+ caracteres. La base no es la de 5083.
- `backend/verify-be07-auth.ps1 -IncludeClinical`: prueba aislada con contraseña aleatoria y puerto 5087; no afecta las demos. Incluye las 20 comprobaciones de BE-07 y las nuevas de perfiles, recuperación y ficha clínica.
- `backend/verify-be10-regression.ps1`: ejecuta BE-02 a BE-09, usando puerto 5089 para BE-04 y proyectos aislados. No utiliza ni restablece las instancias 5083 y 5088. BE-06 comprueba también los conteos iniciales.
- No usar `legacy` en el prototipo clínico: solo sirve a las pruebas originales. Ninguno de los entornos pretende estar listo para producción.

## FE-06: sesión

`POST /api/auth/login`, JSON `{ "usuario": "secretaria.demo", "contrasena": "<contraseña demo>" }`. Enviar `X-MediSlot-CSRF: 1` en todas las mutaciones, incluido login y logout. Mantener `Idempotency-Key` para las operaciones antiguas que lo requieren. El backend ignora `X-Usuario-Id` como autoridad en modo autenticado.

`GET /api/auth/me`: mismo objeto de sesión. `POST /api/auth/logout`: 204 y anulación del token de sesión servidor. Sesión por cookie HTTP-only, SameSite estricto, expiración de ocho horas reales; usar proxy Angular mismo origen. No guardar contraseña/token en almacenamiento local ni enviarlos en URL. Login incorrecto y sesión ausente: 401; acceso indebido o falta de cabecera CSRF: 403.

```json
{
  "usuarioId": "SEC-DEMO-01",
  "nombreCompleto": "Daniela Montes Rojas",
  "rol": "secretaria",
  "centros": [{"id":"CEN-01","nombre":"Centro Médico Aurora Providencia"}],
  "profesionalId": null,
  "permisos": ["agenda:read","agenda:write","ofertas:write","recordatorios:write","paciente:read","demo:reset"]
}
```

Usuarios: `secretaria.demo`, `secretaria2.demo`, `medico.demo` (PROF-01), `medico.prof-02.demo` a `medico.prof-08.demo`, `jefatura.demo`. Todos ficticios. La contraseña se configura localmente, no en el código. Jefatura solo ve reporte y el historial de ofertas de su centro; secretaria no consulta ficha clínica. El usuario `secretaria.demo` puede ejecutar escenarios y reiniciar solo en demo aislada. Secretario/a 2 no tiene ese permiso.

## Lista de espera

`GET /api/lista-espera?centroId=CEN-01` retorna `{ centroId, pacientes: [{ pacienteId, prioridad, fechaIngreso, centroId, especialidad: { codigo, valor, alias }, paciente }] }`. Coincide con `ListaEspera` de FE-05, con la identidad `paciente` añadida en modo clínico (null en legacy); entradas activas, prioridad Alta/Media/Baja y fecha de ingreso ascendente por regla de negocio, desempate por ID. En modo clínico solo secretaria del centro; el filtro no incluye pacientes de otros centros. Se conserva el modo legacy para la regresión. El registro inicial de CEN-01 contiene 38 entradas.

## Agenda médica

`GET /api/medicos/me/agenda?fecha=2026-12-16&centroId=CEN-01` tiene el formato de `/api/agenda`, filtrado obligatoriamente por el profesional de sesión. En modo clínico, `/api/agenda` también limita al médico a su profesional; jefatura no tiene acceso a citas individuales. Los DTO de cita agregan `paciente`, `profesional` y `origen` en clínica. Los DTO de candidato/oferta agregan `paciente` para secretaria; jefatura no recibe identidades. `GET /api/catalogos` agrega `nombreCompleto` al profesional en clínica. Oferta recuperada usa el evento de creación real, no un autor inventado. Las acciones de transición quedan vacías en agenda médica.

```ts
interface PacienteIdentidad { pacienteId:string; nombres:string|null; apellidoPaterno:string|null;
  apellidoMaterno:string|null; nombreCompleto:string|null; edad:number|null }
interface ProfesionalIdentidad { profesionalId:string; nombreCompleto:string|null }
interface OrigenCita { tipo:'importada'|'recuperada'; creadaEn:string|null;
  creadaPor:{usuarioId:string;nombreCompleto:string}|null }
```

## Paciente y ficha (BE-08/09)

- `GET /api/pacientes/{id}/resumen`: identidad anterior aplanada más `fechaNacimiento`, `identificadorFicha`, `tipoIdentificadorCodigo`, `contacto { telefono, correo, preferencia }` o null, `comuna`, `prevision`, `datosFicticios:true`. Secretaria con cita/espera en su centro; médico con cita propia no cancelada ni ausente. No existe acceso por rol jefatura. Contactos de prueba no contactables o null.
- `GET /api/pacientes/{id}/asistencias`: `{ pacienteId, asistencias:[{fecha,estado,fuente:'original'}] }`, mismo acceso. No atribuir profesional o diagnóstico a la fuente original.
- `GET /api/pacientes/{id}/ficha`: solo médico con relación anterior, en clínica. Devuelve objeto `paciente`, `datosFicticios:true`, `resumen:string|null`, arreglos `antecedentes`, `alergias`, `medicamentosRegistrados` con `{descripcion,fecha,fuente:'simulada'}`, `atenciones` con `{id,fecha,profesionalNombre,especialidad,resumen,fuente:'simulada'}` y `resultados` con `{nombre,valor,unidad,fecha,fuente:'simulada'}`. Las personas sin ejemplo clínico reciben arrays vacíos; no inferir ausencia de antecedentes. Sin edición o prescripción.
- Se audita cada lectura de ficha autorizada y denegada de usuario autenticado, sin contenido clínico. PAC-014 es demostrable después de recuperar su cupo con PROF-01. Antes de dicha relación, el médico no puede abrir la ficha; tampoco secretaría o jefatura, en ningún momento.

## Pendientes

- BE-10 aprobado en PowerShell de Gustavo. Ejecutar pruebas frontend con la API clínica, no con mocks, y registrar la aceptación FE-08.
- Regenerar tipos frontend con OpenAPI v1.1.0, probar la API clínica y coordinar commits; no hacer merge/push unilateral.

## Extensión BE-11 / FE-09 — registro de atención (contrato v1.2.0)

Motivación: el médico necesita registrar el resultado de la visita, no solo leer antecedentes. BE-11 está implementado pero pendiente de compilación y validación real; el contrato v1.2.0 formaliza la extensión a solicitud del integrador; la ejecución real todavía debe aprobarse.

Flujo: secretaría confirma la cita y registra llegada conforme a R1. El médico asignado abre la cita `llego`, registra motivo, hallazgos, resultado y observaciones opcionales, y confirma «Guardar y finalizar atención». La API persiste una sola nota final y registra transición `llego -> atendida` en la misma transacción. En clínica, secretaría ya no puede cerrar `atendida` directamente; la regresión legacy conserva R1 original. Importadas `atendida` no reciben notas inventadas. No agregar estado nuevo, diagnóstico automático, receta ni firma legal. Los textos introducidos deben ser ficticios. No hay borrador persistido ni edición de la nota cerrada en este bloque.

`GET /api/citas/{id}/atencion` (solo médico de la cita y centro). Devuelve `EstadoAtencion` con `atencion: null` si aún no hay visita; `puedeRegistrar` es true únicamente para una cita en `llego` sin nota.

`POST /api/citas/{id}/atencion` JSON `{version, motivo, hallazgos, resultado, observaciones}`. Cabeceras `X-MediSlot-CSRF: 1` e `Idempotency-Key` obligatorio. Motivo 1–1000, hallazgos 1–4000, resultado 1–2000 y observaciones opcionales hasta 2000 caracteres. Reintento de misma clave/payload retorna la misma visita; una segunda nota o versión/estado inválido devuelve 409, otro rol/profesional devuelve 403, sesión ausente 401. No confiar en el actor de cabecera.

```ts
interface AtencionRegistrada {
  citaId: string; profesionalId: string; profesionalNombre: string; actorId: string;
  registradaEn: string; motivo: string; hallazgos: string; resultado: string;
  observaciones: string | null; datosFicticios: true; fuente: 'simulada';
}
interface EstadoAtencion {
  citaId: string; pacienteId: string; estado: string; version: number;
  puedeRegistrar: boolean; atencion: AtencionRegistrada | null;
}
```

La ficha `GET /api/pacientes/{id}/ficha` agrega `visitasRegistradas: AtencionRegistrada[]`, sin mezclar con `atenciones` históricas simuladas y sin exponerlo a secretaria o jefatura. FE-09: botón por cita «Registrar atención» solo en `llego`, formulario accesible con texto de datos ficticios, validación de longitud, confirmación antes de cerrar, manejo de conflictos, actualización de agenda y enlace a nota final/historial. No pedir notas clínicas desde vistas no médicas. Mantener FE-08 y pruebas existentes.

Validación real: `backend/verify-be07-auth.ps1 -IncludeVisit` (ejecuta pruebas de BE-07/08/09 además de la nueva visita BE-11). OpenAPI v1.2.0 sincronizado; validar la ejecución antes de declarar integrada FE-09.
