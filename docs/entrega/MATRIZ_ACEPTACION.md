# MediSlot — Matriz de aceptación P1

Fecha de corte: 21-12-2026. Fuente de requisitos: enunciado oficial P1 facilitado por Gustavo y `data/ejemplos_aceptacion.json`. Resultados históricos sustentados por los handoffs y salidas de pruebas comunicadas por Gustavo/Claude, no una nueva ejecución de todas las suites. Esta matriz no certifica software clínico real.

## Reglas y casos obligatorios

| ID | Criterio verificable | Evidencia | Estado histórico |
|---|---|---|---|
| R1 / CA4 | agendada → confirmada → llegó → atendida; cancelada/no_asistio solo desde agendada/confirmada; CIT-0001 atendida rechaza no_asistio (409). | `verify-be02.ps1`, `verify-be07-auth.ps1`, `criterios.spec.ts` | PASS |
| R2 / CA3 | Cancelación elegible ≥60 min; a 30 min no libera; ausencia no crea cupo. | `verify-be02.ps1`, `verify-be04.ps1`, `criterios.spec.ts` | PASS |
| R3 / CA1 | Prioridad Alta > Media > Baja; antigüedad ascendente; orden PAC-022, PAC-014, PAC-031. | `verify-be02.ps1`, `criterios.spec.ts` | PASS |
| R4 | Especialidad/centro iguales; sin solape; PAC-070 excluido de CEN-01, PAC-060 excluido por CIT-0086, PAC-061 recomendado. | `verify-be02.ps1`, `verify-be07-auth.ps1`, `criterios.spec.ts` | PASS |
| R5 / CA2 | PAC-022 rechaza, PAC-014 siguiente, dos ofertas con actor/fecha/respuesta; no contestó avanza; reintento sin duplicado; no API de borrado. | `verify-be03.ps1`, `verify-be07-auth.ps1`, `criterios.spec.ts` | PASS |
| R6 | Un box no admite dos citas solapadas; exclusión PostgreSQL por centro/box e intervalo; aceptar concurrentemente crea una sola cita. | `InitialSchema.cs`, `verify-be03.ps1` | PASS |
| R7 / CA5 | PAC-052 con ausencias 05-10 y 20-11 aparece con riesgo en agenda 16-12; al menos 2 dentro de 90 días. | `verify-be02.ps1`, `verify-be04.ps1`, `criterios.spec.ts` | PASS |

Los cinco CA se reproducen en ambiente aislado. Para R6, se agregó una aserción SQL directa de la restricción no_box_overlap a verify-be03.ps1; la ejecución del 21-12-2026 confirmó el rechazo no_box_overlap con paciente distinto, sin persistir fila; la concurrencia devolvió exactamente 200 y 409, con una sola cita y una aceptación. CA4 y CA5 también tienen comprobaciones de solo lectura en el smoke público final (no se intenta mutar el estado de Render). Las restricciones temporales adicionales BE-16 no cambian R1–R7; los estados históricos de origen no se reescriben.

## Historias de usuario y puntos extra

| Historia / adicional | Evidencia | Estado histórico |
|---|---|---|
| Agenda por día, profesional, box y estado | Angular integrado; `criterios.spec.ts`, `fe10-12.spec.ts` | PASS |
| Registrar confirmación, llegada, cancelación, inasistencia y atención autorizada | `verify-be02.ps1`, `verify-be07-auth.ps1`, `atencion.spec.ts` | PASS |
| Recomendación y explicación, rechazo/no contestó/aceptó | `verify-be02.ps1`, `verify-be03.ps1`, `criterios.spec.ts` | PASS |
| Panel jefatura e historial de ofertas | `verify-be04.ps1`, `criterios.spec.ts` | PASS |
| Recordatorios priorizados por riesgo | `verify-be04.ps1`, `criterios.spec.ts` | PASS |
| Códigos N°231 y datos fuente | `verify-seed.ps1`, `verify-be06-profiles.ps1`; catálogos bajo `data/` | PASS |
| URL HTTPS | Smoke informado para commit 33c8b0a | PASS previo a restauración |

## Ampliaciones BE-12 a BE-20

| Bloque | Validación | Estado histórico |
|---|---|---|
| BE-12/14/15 | Búsqueda PAC/nombre sin acentos, páginas deterministas, profesional/especialidad, filtros y contadores | PASS |
| BE-13 | Especialidad de cita/atención persistida, sin crear procedencia falsa | PASS |
| BE-16 | Futuras no pueden llegar/atenderse/no asistir; 409 ProblemDetails | PASS |
| BE-17 | Diez médicos nominales con identidad propia, límites centro/profesional | PASS |
| BE-18 | Notificaciones aisladas, idempotentes, persistencia después de reinicio | PASS |
| BE-19 | Segunda sede ficticia, secretaria multicentro y restringida, recuperación mismo centro | PASS |
| BE-20 | Identidad de actor/rol y nombre, procedencia/historial | PASS |
| BE-21 | Migraciones, concurrencia, TLS local, CSRF y rate limit | PASS |

Evidencia: `backend/verify-be07-auth.ps1`, `verify-be10-regression.ps1`, `verify-be21.ps1`, `verify-be21-hosted-tls.ps1`; handoffs BE12–BE21; suite real de Claude: 216 unitarias, 46 E2E, 1 legacy omitida. axe sin violaciones detectadas, no implica auditoría completa de WCAG.

## Puertas de cierre

| Puerta | Evidencia | Estado al preparar |
|---|---|---|
| Build integrado y código publicado | Código 6a7afe6, commit publicado 33c8b0a | PASS |
| Datos limpios | 26 huellas idénticas, 153 CEN-01 + 12 CEN-02, 13 identidades y grants sin cambios; transacción remota confirmada por el usuario | PASS |
| Nueva contraseña exclusiva demo | 13 cuentas autenticadas; cookie Secure, HttpOnly, SameSite=Strict y logout de cada sesión | PASS |
| PostgreSQL: retiro IP temporal | Gustavo confirmó retiro de la regla /32 tras el último restore. Rotación de infraestructura recomendada como mantenimiento separado. | PASS (confirmación del responsable) |
| Verificación HTTPS posterior a restauración | `backend/verify-release-v16-public.ps1`: 153 citas originales únicas, 0 discrepancias, 12 simuladas, 42 esperas, ausencia de cupos/ofertas/avisos de prueba, CA4/CA5 de lectura, permisos, 13 cuentas y logout; no se modificaron datos operacionales | PASS |
| README y entrega oficial | README, manual, matriz, guía, cierre y formulario preparados; publicación final autorizada por Gustavo | PENDIENTE confirmación de publicación y envío del formulario |

La prueba final pública no altera citas, ofertas, fichas ni notificaciones. Inicia/cierra sesiones efímeras; la prueba de CA3 necesita reloj de laboratorio. No ejecutar resets ni escenarios contra Render.
