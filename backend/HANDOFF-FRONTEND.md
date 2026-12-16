# Handoff de integración BE-01–BE-04

Fecha: 16-12-2026. Responsable backend: Codex. Sin cambios en frontend ni en el contrato v1.

## Estado comprobado

Gustavo ejecutó desde su PowerShell:

- verify-seed.ps1: PASS, antes/después de reinicio 153,40,396,132,0,76,2,7,16,346.
- verify-be02.ps1: PASS reloj, CA1, CA3, CA4, CA5, 60 min exactos, reintento, exclusión por centro y conflicto PAC-060.
- verify-be03.ps1 (tras corregir normalización de arreglo de PowerShell): PASS CA2 historial de dos ofertas, aceptación, idempotencia, dos solicitudes simultáneas HTTP 200/409, cita original y reemplazo, persistencia 1 cita/1 evento/1 entrada cerrada.
- verify-be04.ps1: PASS dashboard inicial, escenarios disponibles, recordatorio PAC-052 y su reintento, CA3 demo, cancelación tardía, restauración del escenario, KPI de recuperación y reinicio de demo.

Contra PostgreSQL real y API HTTP de instancias aisladas. Estas pruebas no sustituyen la validación E2E de navegador.

## API para integración frontend

Usar la instancia de demostración aislada del backend (no el contenedor de pruebas, que se detiene):

    cd <worktree medislot-codex>
    .\backend\start-demo.ps1

En el worktree frontend, ejecutar desde frontend/:

    $env:MEDISLOT_API_URL='http://127.0.0.1:5083'
    npm run start:api

Ruta relativa del proxy: /api y /health. Los mocks no deben participar en el modo integration. Puerto backend 5083 (demo reiniciable); 5080 corresponde a la instancia normal no reiniciable.

## Contratos operativos

- Cita.estado y accionesPermitidas vienen del servidor; enviar destino y version. X-Usuario-Id + Idempotency-Key en escrituras.
- POST transiciones devuelve cita y cupoLiberado. Cancelación tardía es HTTP 200 con cupoLiberado null, no un error.
- GET candidatos vuelve a evaluar elegibilidad. POST iniciar oferta exige el primer candidato; rechazo/no_contesto crea siguiente oferta pendiente automáticamente. No hacer otra llamada de inicio si siguienteOferta ya existe.
- Al aceptar, se devuelve citaCreada junto con oferta y cupo; actualizar agenda, bandeja e indicadores; manejar 409 recargando el estado.
- La tasa se expresa de 0 a 100 y puede ser null. Las horas recuperadas representan capacidad reasignada.
- GET /api/demo/escenarios expone CA1, CA2, CA3, CA4, CA5, DERMATOLOGIA. POST escenario devuelve reloj y rutaSugerida, no resultados prefabricados: el usuario ejecuta la cancelación/respuesta.
- Reinicio/escenario disponible solo en proyecto aislado con base medislot_demo, ambiente Development y AllowDemoReset. Reinicio elimina datos operativos del conjunto demo, no del entorno normal. No habilitar en producción ni sobre bases compartidas. Reloj y recibos de reinicio demo en memoria; se reinician al reiniciar el proceso.
- Usuarios SEC-DEMO-01, SEC-DEMO-02 y JEF-DEMO-01 son ficticios. X-Usuario-Id no autentica.

## Siguiente paso Claude Code

Finalizar FE-02 con commit limpio y pruebas de frontend. Ejecutar integración real agenda y panel de cita. Después FE-03 flujo completo con backend, FE-04 dashboard/recordatorios/demo y FE-05 pruebas Playwright. No fusionar a main ni modificar otro worktree sin aprobación de Gustavo.
