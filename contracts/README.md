# Contrato v1 aprobado

## Revisión 1.0.1 (integración FE-02–FE-04)

El reporte incluye `citasPorEstado` con los seis estados y conteos de la misma cohorte de citas (fecha, centro, especialidad). Esto evita consultar una agenda por día para el panel. Los errores de parámetros faltantes y estados inexistentes son HTTP 400 ProblemDetails; una transición entre estados válidos pero prohibida sigue retornando 409. Las rutas sugeridas por escenarios son `/agenda?fecha=...&centro=...&cita=...`. Las demás rutas y campos conservan el contrato v1. Regenerar tipos OpenAPI en el frontend tras integrar esta revisión.

OpenAPI 3.1, serializado como JSON (válido como YAML). Los campos y códigos de estado son fuente compartida. Frontend genera tipos y trabaja con mocks explícitos. Backend implementa el contrato; cualquier discrepancia requiere aprobación del integrador.

Fechas de servidor con offset ISO 8601; reloj de referencia 16-12-2026 12:00, America/Santiago. GET /api/sistema/reloj manda la hora. CA3 se prepara en conjunto demo aislado: CIT-0068, 17-12-2026 09:30; el usuario ejecuta cancelación real y se verifica HTTP 200 sin cupo. CA1 se prepara a las 09:00 o antes. Las rutas demo están deshabilitadas fuera del entorno aislado.

Al aceptar: transacción única revalida oferta, cupo, candidato y conflictos; crea cita agendada con mismo intervalo/box/profesional/centro, conserva cita original cancelada, cierra la oferta y marca recuperado, desactiva entrada de espera; devuelve citaCreada, cupo, oferta, siguienteOferta null. Rechazo/no_contesto crea siguiente oferta pendiente si hay candidato y deja citaCreada null. Si no queda candidato, no crear oferta; mantener cupo libre hasta su expiración. No modificar prioridades por riesgo. No permitir agenda manual. 409 para conflictos reales; cancelación tardía válida retorna 200.

Tipo de consulta de la nueva cita: conservar código del cupo origen como supuesto de prototipo, ya que lista_espera no trae tipo de consulta; documentar limitación. Tipo identificador del paciente proviene de la entrada de espera.

X-Usuario-Id es actor simulado, no autenticación. Idempotency-Key obligatorio en escrituras; misma clave + mismo payload retorna el resultado previo, mismo identificador con otro contenido = 409. Versión requerida en transición de cita. El backend es fuente de acciones permitidas y ranking. Reportar códigos de error estables y correlationId. Evitar que mocks se activen fuera del entorno de desarrollo.

Contrato aprobado para implementación, no verificado todavía contra un servidor existente.
