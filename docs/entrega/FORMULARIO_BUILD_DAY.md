# Formulario de entrega — Problema 1 Full-stack

Material preparado para copiar en el formulario oficial. **Enviar después de que las puertas de cierre de la matriz estén aprobadas y se publique el README definitivo.**

## URL del repositorio

https://github.com/gustavoamv2/medislot-build-day

La rama de evaluación es `release/render`; confirmar que el enlace del evaluador abre esta rama o indicar expresamente la rama en el README. URL directa: https://github.com/gustavoamv2/medislot-build-day/tree/release/render

## URL de demo desplegada

https://medislot-build-day.onrender.com

## ZIP

No necesario: se entrega repositorio. No adjuntar archivos de respaldo, credenciales de infraestructura, node_modules, .git, dist ni build.

## README: decisiones técnicas y uso de IA (texto breve para copiar)

MediSlot resuelve la gestión ambulatoria de cupos no aprovechados con una interfaz Angular 19, API REST ASP.NET Core .NET 8, EF Core y PostgreSQL 16. El backend controla las transiciones de estado, cancela y libera cupos elegibles desde 60 minutos y aplica una recomendación determinista por prioridad clínica y antigüedad. Solo recomienda pacientes del mismo centro y especialidad sin conflicto de agenda. Los rechazos/no respuestas generan la siguiente oferta, se mantiene el historial y la aceptación se ejecuta de forma transaccional. PostgreSQL impide solapamiento de box y duplicaciones, y la jefatura consulta indicadores agregados. Incorporamos agenda por perfil, búsqueda, recordatorios de riesgo, especialidades, cuentas individuales de médicos y notificaciones persistentes. Usamos los catálogos N°231 suministrados y preservamos los datos ficticios originales con fecha de referencia 16-12-2026; el segundo centro adicional se identifica como simulación. No se integran fichas reales ni se envían llamadas/mensajes. El login y las fichas ficticias son extensiones de demo.

Gustavo Molina coordinó Claude Code para frontend y E2E, y Codex para backend, arquitectura, migraciones y pruebas. Se usaron ramas separadas y OpenAPI como contrato compartido. Validamos sus resultados con los archivos originales, CA1–CA5, pruebas de transiciones y ranking, concurrencia, persistencia, autenticación, permisos, builds y smoke checks HTTPS. El backend de regresión BE-01–BE-21, 216 pruebas unitarias de frontend y 46 E2E reales pasaron (1 legacy omitida); la base publicada se restauró al dataset original más las ampliaciones simuladas; el smoke HTTPS final verificó las 153 citas originales sin diferencias en los campos cotejados, las 12 simuladas, las 13 cuentas y sus permisos. La prueba PostgreSQL aislada de box ocupado y aceptación concurrente confirmó 200/409 y una sola cita persistida. La IA no decide las prioridades clínicas. El README del repositorio contiene los comandos de ejecución, cuentas ficticias de evaluación y trazabilidad detallada. No se afirma aptitud para uso clínico real ni resultados de carga no medidos.

## Horas dedicadas (opcional)

Ingresar el número real estimado por Gustavo, si lo conoce; si no, dejar vacío. No inventar horas.

## Pregunta de defensa

Si la lista crece a 5.000 personas conservamos exactamente prioridad clínica, antigüedad, filtros y desempate determinista. La versión actual ordena en memoria los candidatos de la especialidad. Proponemos filtrar/ordenar en PostgreSQL con índices compuestos, excluir conflictos y ofertas previas con consultas indexadas y paginar, manteniendo aceptación transaccional y revalidación. Probaríamos equivalencia con CA1, conflicto horario y mismo centro, concurrencia, plan de ejecución y latencias p50/p95/p99. Estos resultados de rendimiento no se han medido todavía.