# MediSlot — Handoff backend BE-12 a BE-15 / frontend FE-10 a FE-14

Fecha: 21-12-2026. Rama: feat/codex-backend. Base Git: f7f68c8.
Estado: compilación Docker/PostgreSQL y suite autenticada completa aprobadas por Gustavo; cambios aún sin commit. No se ha actualizado release/render, main ni frontend. Contrato compartido v1.2.0 sigue vigente hasta aprobación de Gustavo; propuesta v1.3.0 en backend/openapi-v1.3.proposed.json, generable con backend/propose-openapi-v13.ps1 (PowerShell 7).

## Entorno de integración

- API clínica: http://127.0.0.1:5088 ; GET /health.
- Desde el worktree backend, configurar MEDISLOT_DEMO_PASSWORD (contraseña exclusivamente ficticia de al menos 12 caracteres; no guardarla en Git) y ejecutar .\backend\start-clinical-demo.ps1. Usar proxy Angular del mismo origen y cookies HTTP-only; no guardar sesiones ni credenciales en localStorage.
- Suite aprobada: .\backend\verify-be07-auth.ps1 -IncludeClinical -IncludeVisit, proyecto aislado del 21-12-2026 medislot-be07-558b0249, puerto 5087. Compiló y arrancó con PostgreSQL 16; detuvo solo sus contenedores al finalizar.
- La instancia publicada en Render sigue intacta; integrar y verificar localmente primero.

## BE-12 / FE-11 — búsqueda global de citas

GET /api/citas/buscar

| Parámetro | Tipo | Requerido / semántica |
|---|---|---|
| q | string | Sí; nombre/apellido/nombre completo o PAC parcial; hasta 120 caracteres, al menos una letra o dígito |
| centroId | string | No; debe coincidir con centro autorizado; si se omite, se usa el centro de sesión |
| profesionalId | string | No; médico solo su propio PROF |
| estado | EstadoCita | No; agendada, confirmada, llego, atendida, cancelada, no_asistio |
| fechaDesde | date YYYY-MM-DD | No; inclusiva en America/Santiago |
| fechaHasta | date YYYY-MM-DD | No; inclusiva en America/Santiago |
| pagina | integer | No; 1 por defecto, mínimo 1 |
| tamanoPagina | integer | No; 20 por defecto, rango 1–100 |

Sin fechaDesde/fechaHasta se consulta toda la agenda autorizada, no solo el día visible. Orden: inicio ascendente y después id, desempate determinista. Búsqueda insensible a mayúsculas y diacríticos; no hay búsqueda aproximada por errores ortográficos. Los nombres desconocidos son null.

Ejemplo de consulta: GET /api/citas/buscar?q=PAC-052&pagina=1&tamanoPagina=20.

Ejemplo JSON ilustrativo, no es una captura de esa consulta:

~~~json
{
  "pagina": 1,
  "tamanoPagina": 20,
  "total": 1,
  "citas": [
    {
      "id": "CIT-EJEMPLO",
      "pacienteId": "PAC-EJEMPLO",
      "pacienteNombreCompleto": "Paciente Ficticio",
      "inicio": "2026-12-16T14:00:00-03:00",
      "fin": "2026-12-16T14:30:00-03:00",
      "estado": "confirmada",
      "profesional": { "profesionalId": "PROF-01", "nombreCompleto": "Profesional Ficticio" },
      "especialidad": { "codigo": "3", "valor": "Cardiología", "alias": "Cardiología" },
      "centro": { "id": "CEN-01", "nombre": "Centro Médico Aurora Providencia" }
    }
  ]
}
~~~

No contiene contacto, riesgo, ficha ni información clínica. Sin coincidencias retorna 200 con total:0 y citas:[]; una página posterior a los resultados retorna citas:[] conservando total. Seleccionar resultado debe trasladar agenda a su fecha y centro, cargar /api/agenda o /api/medicos/me/agenda, localizar por id y abrir detalle existente; no hay GET /api/citas/{id} genérico. El DTO de búsqueda no contiene version ni accionesPermitidas y nunca debe usarse directamente para mutar una cita. No almacenar términos de pacientes en logs de UI.

Secretaria: consultas de su centro. Médico: solo citas de su PROF y centro. Jefatura: 403 para búsqueda individual. Identidad derivada de cookie, no de X-Usuario-Id. Sin sesión: 401 SESION_REQUERIDA. Legacy: 404 MODO_CLINICO_DESHABILITADO. Permiso: 403 ACCESO_DENEGADO. Entrada inválida: 400 BUSQUEDA_INVALIDA, PAGINA_INVALIDA, ESTADO_INVALIDO o FECHA_INVALIDA; errores de binding usan ProblemDetails existente. Respuesta application/problem+json con title, status, detail, codigo y correlationId.

Frontend: debounce, cancelar consultas obsoletas, limpiar búsqueda, paginación, accesibilidad, estados de carga/error/vacío y manejo de 401/403. No buscar solo en grilla cargada ni mandar fechas implícitas si la búsqueda es global.

## BE-13 / FE-12 — especialidad

Agenda y búsqueda devuelven especialidad: {codigo, valor, alias} de la cita (no del perfil actual del médico). Mostrar valor como nombre descriptivo, alias opcional. No inferir especialidad por box, nombre ni profesional. El identificador histórico reside en Appointment.SpecialtyCode; las importadas mantienen código fuente.

GET /api/citas/{id}/atencion devuelve EstadoAtencion, ahora con especialidad incluso si atencion es null. POST /api/citas/{id}/atencion mantiene payload, cabeceras X-MediSlot-CSRF:1 e Idempotency-Key, y devuelve EstadoAtencion con atencion.especialidad. GET /api/pacientes/{id}/ficha incluye especialidad en cada visita registrada. Los esquemas EstadoAtencion y AtencionRegistrada agregan el campo requerido especialidad en v1.3 propuesta; no eliminan campos.

Ejemplo ilustrativo:

~~~json
{
  "citaId": "CIT-EJEMPLO",
  "pacienteId": "PAC-EJEMPLO",
  "estado": "llego",
  "version": 2,
  "puedeRegistrar": true,
  "especialidad": { "codigo": "3", "valor": "Cardiología", "alias": "Cardiología" },
  "atencion": null
}
~~~

FE-12 muestra especialidad en encabezado y visita cerrada; si se conecta a v1.2, usar guardia de compatibilidad y mostrar "Especialidad no disponible" cuando falte. No exponer ficha a secretaría o jefatura.

## BE-14 / FE-14 — profesionales

GET /api/catalogos: profesionales: [{id, centroId, especialidadCodigo, nombreCompleto?}]. Correlacionar especialidadCodigo con especialidades[].codigo para nombre de especialidad. Secretaria: profesionales del centro; médico: un único profesional propio; jefatura: lista vacía en modo clínico. Legacy conserva catálogo previo. La agenda contiene profesionalId y, en clínica, profesional: {profesionalId, nombreCompleto}. Priorizar nombre visible; código secundario. No asumir que el catálogo contiene profesionales de otros centros.

## BE-15 / FE-10 — tarjetas de estados

- GET /api/agenda?fecha=2026-12-16&centroId=CEN-01&estado=atendida
- GET /api/medicos/me/agenda?fecha=2026-12-16&centroId=CEN-01&estado=atendida

Ambos aceptan profesionalId, boxId, especialidadCodigo y estado opcionales. En agenda médica, la API impone PROF de sesión. Respuesta conserva {ahora,citas,totales}: citas se filtra por estado, totales incluye los seis estados del contexto de fecha/centro/profesional/box/especialidad sin aplicar el filtro de estado. NO recalcular las seis tarjetas desde citas filtradas.

Ejemplo ilustrativo de totales: {"agendada":1,"confirmada":2,"llego":0,"atendida":39,"cancelada":0,"no_asistio":9}. Las cantidades reales se consultan; al pulsar tarjeta, enviar estado técnico; al pulsar nuevamente, omitir estado. Usar botón accesible y aria-pressed.

## FE-13 / salto de fecha

No se necesita endpoint nuevo. Agenda de secretaría y médica aceptan fecha requerida YYYY-MM-DD. Hoy usa reloj backend (/api/sistema/reloj o ahora de agenda), no reloj navegador. Conservar anterior/siguiente e incorporar "Ir a una fecha". Permitir fechas pasadas y futuras sin asumir que se pueden ejecutar transiciones futuras.

## BE-17 / cuentas ya existentes

DemoIdentitySeed.EnsureAsync crea cuentas individuales por profesional (PROF-01: medico.demo; PROF-02 a PROF-08: medico.prof-02.demo ... medico.prof-08.demo). Sesiones tienen ProfessionalId y CenterId; contraseñas se almacenan como hash. Suite aprobó autenticación de dos médicos, aislamiento y denegación de suplantación. Validación exhaustiva de ocho cuentas queda pendiente para BE-17; no duplicar seed. Las cuentas demo comparten contraseña de entorno y no existe en este bloque gestión de usuarios productiva.

## Archivos y migración

- AppointmentSearch.cs; ruta en Endpoints.cs, allowlist de DemoAuth.cs, función de base en MediSlotDbContext.cs.
- Migración 202612210001_AppointmentSearchSchema crea función SQL medislot_fold(text) (up) y la elimina (down); conserva tablas y datos originales. Aplicada con base nueva de suite; pendiente probar upgrade desde v1.2 existente.
- ClinicalVisitEndpoints.cs, PatientProfiles.cs: especialidad basada en cita.
- Endpoints.cs: alcance catálogo y totales globales. Policies.cs: tolerancia a medianoche omitida por DST de Santiago. Program.cs: reduce registro de URLs con nombres/PAC.
- verify-be07-auth.ps1: cobertura BE-12–15, selección de nombre acentuado independiente de encoding PowerShell.
- propose-openapi-v13.ps1: contrato candidato reproducible; sin modificar contracts/openapi.yaml.
- HANDOFF-BE12-BE15.md y openapi-v1.3.proposed.json: entrega para integración.

## Evidencia y puerta de integración

Resultado reportado desde PowerShell de Gustavo: compilación Docker, PostgreSQL healthy, autenticación, CSRF y logout, roles/centros, búsqueda parcial/insensible a acentos, paginación 153 citas en 2 páginas, parámetros inválidos, contadores 6 estados, cancelación/recuperación CA2, procedencia, ficha y auditoría, segundo médico, cierre idempotente de atención y especialidad: PASS. Script terminó con PASS BE-07 y BE-11; contenedores aislados detenidos. No implica aceptación E2E Angular ni prueba de TLS hosted, upgrade, rate-limit o regresión completa BE-01 a BE-11.

Claude puede implementar FE-10 a FE-14 contra estos endpoints y tipos. Para generar tipos desde la propuesta usar openapi-typescript apuntando al JSON de backend, sin editar contrato compartido unilateralmente. FE-15 notificaciones depende de BE-18; no simular persistencia. BE-16 temporalidad, BE-19 multicentro y BE-20 autoría aún no forman parte de esta entrega.

Antes de compartir contrato en contracts/openapi.yaml: aprobación de Gustavo y commit separado del contrato; confirmar integración Angular contra API clínica local. Sin push, merge, Render ni modificaciones de frontend.
