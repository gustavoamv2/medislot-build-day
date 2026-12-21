# BE-16 — Validación temporal de estados

21-12-2026. Base: BE-12 a BE-15 (0b0fdf7).

Autoridad: DemoClock del servidor y día calendario en America/Santiago. Para citas cuya fecha local es posterior a la fecha local del reloj oficial, no se permite registrar llego, atendida ni no_asistio. Confirmada y cancelada siguen sujetas a las reglas de transición existentes y a la regla de liberación >=60 minutos. No se introduce una restricción de hora dentro del mismo día: las llegadas anticipadas están permitidas y se preservan los escenarios CA1-CA5.

API: POST /api/citas/{id}/transiciones y POST /api/citas/{id}/atencion bloquean nuevas transiciones futuras en el servidor con HTTP 409, application/problem+json, codigo CITA_FECHA_FUTURA y correlationId. Las transiciones ilegales siguen devolviendo sus errores originales; la clínica no permite a secretaría cerrar una atención. Un reintento idempotente de una operación ya ejecutada conserva su resultado original. No se cambian payloads ni estructura OpenAPI.

Frontend FE-16: consumir accionesPermitidas de GET /api/agenda, y puedeRegistrar de GET /api/citas/{id}/atencion. No reconstruir la máquina de estados en Angular. Mostrar el detalle de ProblemDetails ante un conflicto temporal, refrescar agenda y hacer visibles las opciones válidas. FE-13 usa fecha local del reloj de servidor; puede navegar días futuros sin ejecutar asistencia.

Datos originales: 153 citas del 16, 17 y 18 de diciembre; cero citas del 17-18 en llego, atendida o no_asistio. Una instancia persistida puede tener atenciones del día 17 tras haber adelantado el reloj, si al reiniciar la API demo vuelve a su referencia del día 16. Al iniciar, se cuenta y registra esa inconsistencia sin nombres, sin alterar datos ni auditoría. No corrige registros importados o persistidos. La persistencia del reloj de simulación fuera de escenarios aislados no está incluida en BE-16.

Evidencia real aportada por Gustavo: proyecto aislado medislot-be07-7e1cdd9f, compilación Docker y PostgreSQL healthy. Pruebas aprobaron bloqueo futuro de llegada, no-asistió y cierre médico (409, código, tipo de respuesta y correlación), estado/versión intactos, confirmación y cancelación futuras, llegada el propio día, reinicio sin modificación de datos, cierre médico deshabilitado ante estado persistido futuro, ningún registro clínico generado y advertencia de anomalía al arranque. También PASS búsqueda, filtros, roles, sesión, CSRF, recuperación, autoría, ficha, acceso/auditoría, cierre idempotente, logout. No es la regresión completa BE-01 a BE-11 ni el smoke test hosted TLS.

Verificación: .\backend\verify-be07-auth.ps1 -IncludeClinical -IncludeVisit. Sin migraciones nuevas; la suite se ejecuta en un proyecto separado de 5088. No modificar data/, frontend, contrato compartido, main o release/render.
