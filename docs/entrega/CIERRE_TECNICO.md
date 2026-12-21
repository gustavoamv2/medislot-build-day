# Informe de cierre técnico — MediSlot v1.6

**Desafío P1 Full-stack UC CHRISTUS.** Datos ficticios, no sistema clínico real. Responsable de integración y revisión: Gustavo Molina.

## Arquitectura

```mermaid
flowchart LR
    S[Secretaría] --> W[Angular 19 / HTTPS]
    M[Médico] --> W
    J[Jefatura] --> W
    W --> A[ASP.NET Core 8 / REST]
    A --> G[Sesión, CSRF, roles y centro]
    G --> D[Agenda, cupos, ranking, ofertas, avisos]
    D --> P[(EF Core / PostgreSQL 16)]
    P --> H[Historial y trazabilidad]
    C[OpenAPI 1.6] -. contrato .-> W
    C -. contrato .-> A
```

Render aloja la imagen Docker multi-stage frontend/backend en un mismo origen. El reloj del servidor gobierna las reglas de negocio. Persistencia relacional y migraciones, restricción de box/paciente en intervalos, control de concurrencia y unicidad de oferta pendiente. Los actores derivan de la sesión. La lectura clínica es ficticia y se acota por relación asistencial; las nuevas atenciones se persisten. Roles, centros y profesionales son dimensiones separadas.

## Datos y procedencia

El original reconstruido del material proporcionado se conserva en `data/` (valores preservados; BOM/finales de línea pueden diferir del material original). CEN-01: 153 citas en tres días, 8 médicos/boxes; 38 de 40 esperas originales pertenecen a CEN-01 y dos a CEN-02. Se preservan 396 filas de asistencia y catálogos N°231. El incremento BE-19 añade 12 citas, 2 esperas, 2 médicos/boxes y 14 pacientes ficticios; no se hace pasar por el dataset del desafío. Tras restauración: 165 citas, 42 esperas, 146 pacientes y 10 profesionales; no hay ofertas, cupos, notas de atención ni avisos de pruebas. Las identidades y grants no fueron restaurados ni modificados por esa transacción; auditoría de acceso de seguridad y sesiones se conservaron. Respaldo privado previo en el equipo del responsable; no forma parte de la entrega.

## Verificación y publicaciones

- Backend BE-01–BE-21: resultados obtenidos en Docker/PostgreSQL real y comunicados por Gustavo, incluida concurrencia, idempotencia, autenticación, autorización, persistencia, temporalidad, rate limit, migración y TLS local.
- Frontend Claude: 216/216 unitarias; 46 E2E reales aprobadas, 1 legacy omitida; axe sin violaciones detectadas, 375 px sin desborde; Angular producción compilado.
- Integración: contrato OpenAPI 1.6 aprobado y tipos regenerados; código probado 6a7afe6, commit publicado 33c8b0ac2f5f634cbb3c25cbd919d8be65a22819. Imagen integrada (26/26); smoke alojado local con conexiones PostgreSQL TLS sin conexiones sin cifrar; smoke HTTPS real informado antes de la restauración.
- Restauración: 21-12-2026, verificación de 26 huellas SHA-256 de tablas operacionales y huellas de usuarios/grants; 153 CEN-01 + 12 CEN-02, confirmación PASS de la transacción.
- Nueva contraseña pública exclusiva de demo autorizada. El código re-hashea las cuentas y revoca sesiones si cambia la contraseña de aplicación; no modifica operaciones. No confundir con la contraseña de PostgreSQL.
- Certificación final 21-12-2026: smoke HTTPS público PASS, 153/153 IDs únicos y 0 discrepancias en los campos cotejados con el CSV, 12 citas simuladas v1, 42 esperas, sin cupos/ofertas/avisos de prueba, CA4/CA5 de lectura, 13 cuentas y logout. Docker aislado BE-03 PASS: restricción no_box_overlap con pacientes distintos, sin fila persistida; dos aceptaciones concurrentes devuelven 200/409, una cita y una aceptación persistidas. No se modificaron datos operacionales de la demo. Gustavo confirmó retiro de la regla temporal de acceso externo después del último restore y autorizó la publicación de la documentación. Rotación de infraestructura recomendada como mantenimiento separado. Falta confirmar publicación GitHub y envío del formulario.

## Limitaciones honestas

No hay integración con hospital real, llamadas/mensajería, certificación clínica, autenticación institucional ni evaluación completa de seguridad productiva. Los datos clínicos son artificiales. La contraseña común es pública por decisión del responsable para facilitar acceso al entorno de demo; cualquiera puede alterar operaciones, por eso no se usan datos reales, no se habilita reset remoto y se recomienda aislar pruebas de mutación. La auditoría no es un registro criptográficamente inmutable; no existe API de borrado de ofertas, y operaciones privilegiadas de mantenimiento de demo se documentan por separado. El alcance de accesibilidad automatizada no reemplaza revisión humana. No se ha medido carga de 5.000 personas; no se garantiza rendimiento comercial ni continuidad del plan de alojamiento.

## Uso responsable de IA

Codex y Claude Code trabajaron por carriles independientes bajo supervisión humana. Contrato OpenAPI compartido, generación de tipos y validación cruzada. Las reglas R1–R7 y el dataset suministrado se usaron como oráculos de prueba; se solicitaron pruebas negativas y de concurrencia, no solo flujos felices. Los cambios de identidad, procedencia y centros se verificaron contra servidor y base de datos. Los resultados se declararon con límites y pruebas omitidas. No se utiliza IA para decidir qué paciente debe recibir un cupo.

## Respuesta a la defensa: 5.000 personas

En el código actual (`Views.Candidates`, `Policies.PriorityRank`), los registros de la especialidad se materializan, se ordenan por prioridad, antigüedad e ID ordinal, luego se comprueban centro, actividad, ofertas respondidas y conflictos; los conflictos del intervalo se buscan en una colección. La regla de negocio no cambia con 5.000 personas; sí debe mejorar la estrategia de ejecución.

Propuesta: filtrar por centro, código de especialidad y actividad en PostgreSQL; asignar rango numérico de prioridad; índice compuesto para igualdad de filtros y orden; `NOT EXISTS` para solapamientos y ofertas previas; indexar intervalo/paciente; paginación por cursor sin recuperar 5.000 filas innecesarias. Mantener transacción y revalidación al aceptar, restricción de una oferta pendiente y desempate estable. Evaluar un escenario de 5.000 filas ficticias con mezcla de centros, especialidades y conflictos; probar mismo orden que CA1, equivalencia de exclusiones, concurrencia, p50/p95/p99 y plan de ejecución. Es una propuesta de optimización no implementada ni benchmarkeada en v1.6.

## Handoff a Claude

Revisar exclusivamente integración de interfaz de la versión publicada, contraste con criterios, accesibilidad manual (teclado y tamaños objetivo), captura de agenda/riesgo, ranking e historial, tablero y médico. Las pruebas que cambien datos deben ir a laboratorio aislado. Reportar versión, resultados, omisiones y hallazgos sin modificar componentes ni abrir nuevas funcionalidades salvo aprobación humana.
