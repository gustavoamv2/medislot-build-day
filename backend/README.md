# BE-01: persistencia y seed

Desde la raíz de **medislot-codex**:

```powershell
docker compose -f backend/compose.yml up --build -d
docker compose -f backend/compose.yml logs api
Invoke-RestMethod http://localhost:5080/health
docker compose -f backend/compose.yml exec -T db psql -U medislot -d medislot -c 'SELECT (SELECT count(*) FROM "Appointments") AS citas, (SELECT count(*) FROM "WaitEntries") AS espera, (SELECT count(*) FROM "AttendanceHistory") AS historial, (SELECT count(*) FROM "Patients") AS pacientes, (SELECT count(*) FROM "Slots") AS cupos;'
```

Esperado (no comprobado aún): citas 153, espera 40, historial 396, pacientes 132, cupos 0. Reiniciar solo api y repetir conteo; el seed idempotente no modifica el estado operacional. La aplicación arranca después de una migración EF Core explícita y una importación validada dentro de transacción, con recibo del hash de los 12 fuentes. El duplicado histórico se conserva por fila. PostgreSQL exige btree_gist; el usuario local de Compose puede crear la extensión. En producción requeriría aprobación del DBA. La base de datos no publica puerto en el host; API local en 127.0.0.1:5080. Credenciales predeterminadas únicamente para desarrollo local, nunca para despliegue.

No destruir el volumen para repetir el seed. Para parar: `docker compose -f backend/compose.yml stop`.

**Evidencia BE-01 (ejecutada por Gustavo):** la imagen compiló, PostgreSQL arrancó, /health devolvió HTTP 200 y antes/después del reinicio los conteos fueron 153,40,396,132,0,76,2,7,16,346. El log confirmó "Seed ya aplicado; sin cambios." PASS del script.

# BE-02: agenda, reglas y ranking

Implementados GET secretarias, catalogos, reloj, agenda, cupos, candidatos e historial por cupo; POST transiciones y reloj demo. La API de ofertas/respuestas, CA2 y recuperación atómica se completarán en BE-03. El reloj de demo es en memoria y vuelve a su referencia al reiniciar la API. El cambio de reloj actual exige actor y clave, pero su replay persistente está pendiente; no usar como operación de negocio productiva. La lista de cupos vencidos usa una proyección; BE-03 debe cerrar ofertas y estados de forma consistente. La API y los mocks deben usar el puerto 5080 (frontend: MEDISLOT_API_URL=http://localhost:5080).

Verificación de BE-02 (crea dos proyectos Compose aislados, usa puerto 5081, conserva los volúmenes de pruebas y detiene sus contenedores):

```powershell
.\backend\verify-be02.ps1
```

No toca la base de datos normal de demo. **Evidencia BE-02 ejecutada por Gustavo:** PASS reloj, CA5, CA4, 60 minutos exactos, idempotencia, CA1, exclusión por centro y Dermatología, CA3. Ambos contenedores de prueba se iniciaron y detuvieron correctamente.

# BE-03: ofertas y recuperación transaccional

Implementados inicio de oferta, respuesta (acepto, rechazo, no_contesto), siguiente candidato pendiente automático, historial global y aceptación transaccional. Bloqueos transaccionales por cupo y paciente, recibos idempotentes en PostgreSQL y restricciones de exclusión/únicas. Un intento de aceptación concurrente con otra clave recibe 409 si el cupo ya se recuperó. El historial de ofertas conserva eventos de creación/respuesta; la fila Oferta es la proyección. Cupo vencido se proyecta perdido y se persiste al intentar modificarlo; no se inventa una respuesta del paciente. El recordatorio y el dashboard se completarán en BE-04.

```powershell
.\backend\verify-be03.ps1
```

La verificación crea un proyecto aislado en puerto 5082, deja su volumen intacto y detiene contenedores al terminar. **Evidencia BE-03 ejecutada por Gustavo:** PASS CA2 (2 ofertas incluyendo rechazo de PAC-022 y pendiente PAC-014), reintentos, concurrencia exactamente HTTP 200/409, una cita, un evento y una espera cerrada. El script de PowerShell se corrigió para normalizar arreglos JSON. Los cinco CA obligatorios pasaron en el backend.

# BE-04: métricas, prevención y demo

La cohorte del reporte se filtra por la fecha de inicio programada de la cita, centro y especialidad. Tasa % con denominador cero = null; la duración recuperada es capacidad reasignada. Cancelaciones tardías se calculan exclusivamente de eventos de cita con timestamp; las importadas no se califican. Cupos vencidos se determinan según reloj de servidor. Recordatorios son registros simulados, sin mensajería real.

Prueba BE-04 (proyecto aislado, puerto 5083, base medislot_demo):

```powershell
.\backend\verify-be04.ps1
```

Modo demo reiniciable requiere una base de datos llamada **medislot_demo**, ambiente Development, DemoMode y AllowDemoReset habilitados explícitamente. El reset verifica el hash del paquete y repuebla el conjunto de demo en una sola transacción; no existe en la base normal. La API de demo usa barrera exclusiva para reinicios, mantiene solicitudes normales concurrentes y guarda los reintentos de reset en memoria mientras vive el proceso. La carga de escenario NO ejecuta el resultado esperado; prepara fecha y datos, el usuario debe utilizar las acciones reales.

Para iniciar instancia aislada de demostración asociada al frontend:

```powershell
$env:MEDISLOT_DB_NAME='medislot_demo'
$env:MEDISLOT_ALLOW_DEMO_RESET='true'
$env:MEDISLOT_API_PORT='5083'
docker compose -p medislot-demo -f backend/compose.yml up --build -d
```

No usar estos flags en la instancia normal. Frontend: MEDISLOT_API_URL=http://127.0.0.1:5083 (modo demo reiniciable). Para instancia normal sin reset, puerto 5080. No usar los dos procesos de demo con el mismo puerto a la vez. El script BE-04 detiene su proyecto de prueba al finalizar; no borra sus volúmenes.

**Evidencia BE-04 ejecutada por Gustavo:** PASS compilación y arranque, Dashboard inicial, escenarios, recordatorio PAC-052, idempotencia, preparación CA3, cancelación tardía, restauración de escenario, KPI de recuperación (1/1, 100%, 0,5h, 2 ofertas), y reinicio de conjunto demo. Contrato no cambió.

Usar `.\backend\start-demo.ps1` desde el worktree backend para arrancar la instancia aislada de integración frontend en puerto 5083. Consultar `backend/HANDOFF-FRONTEND.md` con la evidencia de pruebas y comportamiento de endpoints. Los E2E de navegador siguen pendientes.

# BE-05: cuatro hallazgos de integración y regresiones

- Parámetros faltantes, JSON inválido y binding de ASP.NET Core generan ProblemDetails con correlationId y sin traza.
- Estado desconocido (filtro o transición) -> 400 ESTADO_INVALIDO; transición conocida prohibida -> 409.
- Los escenarios devuelven /agenda con fecha, centro y cita, sin redirección.
- Reporte añade citasPorEstado: seis estados y los conteos de la cohorte. Contrato 1.0.1; el frontend puede quitar consultas de agenda por día.

Ejecutar `.\backend\verify-be05.ps1` (proyecto de prueba independiente, puerto 5084). Tras confirmar, ejecutar `.\backend\start-demo.ps1` para actualizar el servidor demo de integración, sin borrar su volumen. Pruebas todavía pendientes de ejecución desde PowerShell de Gustavo; no se ha modificado frontend ni main.

# Clinical Demo v1.1.0 — BE-06 a BE-10

**Evidencia del 18-12-2026:** Gustavo ejecutó BE-06, BE-07/08/09 y `verify-be10-regression.ps1` contra Docker y PostgreSQL. La ejecución final terminó con `PASS: BE-10 complete backend regression; CA1-CA5, concurrency, accounting and authenticated clinical workflow.` Se volvieron a ejecutar los bloques BE-02 a BE-09, incluyendo las 34 comprobaciones autenticadas e integradas. No representa una prueba de seguridad productiva ni una validación de software clínico real.

## Ejecución local

```powershell
# Desde la raíz del worktree backend; contraseña exclusivamente de demostración.
$env:MEDISLOT_DEMO_PASSWORD='MediSlotDemo-2026!'
.\backend\start-clinical-demo.ps1
```

API clínica: `http://127.0.0.1:5088`, health en `/health`, proyecto Compose `medislot-clinical`, base de datos aislada. La aplicación se publica en loopback. Usuarios demo: `secretaria.demo`, `secretaria2.demo`, `medico.demo` (PROF-01), `medico.prof-02.demo` a `medico.prof-08.demo`, `jefatura.demo`. No reutilizar contraseñas reales. Los perfiles, datos de contacto y contenidos clínicos son artificiales. La ficha clínica es de lectura y su acceso está limitado por relación asistencial y auditado.

Para la versión inicial sin sesiones, `start-demo.ps1` mantiene 5083 en modo legacy local. No mezclar los dos modos ni usar legacy como API de la versión clínica. No publicar la instancia de desarrollo.

## Regresión reproducible

```powershell
.\backend\verify-be10-regression.ps1
```

Cada suite crea proyectos Compose aislados, sin borrar volúmenes ni modificar las demos 5083/5088. BE-06 verifica los conteos originales y perfiles deterministas; BE-07 ejecuta autenticación, ámbito por centro/profesional, sesión, CSRF y actor real; BE-08/09 comprueba datos administrativos, ficha ficticia, trazabilidad y auditoría. La API se documenta en `contracts/openapi.yaml` v1.1.0; consultar `backend/HANDOFF-CLINICAL.md` para la integración frontend. La regresión backend está aprobada; falta registrar la aceptación de navegador FE-08 con API clínica real.
