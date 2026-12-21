# BE-18 / FE-15 — Notificaciones persistentes del médico

21-12-2026. Base validada anterior: 7904066 (BE-17). Implementación aprobada mediante suite integrada ejecutada por Gustavo (proyecto aislado medislot-be07-10e6a693, 21-12-2026); contrato candidato 1.4.0 en backend/openapi-v1.4.proposed.json. No modificar contracts/openapi.yaml unilateralmente.

## Endpoints
- GET /api/notificaciones/resumen -> {total: integer, noLeidas: integer}.
- GET /api/notificaciones?soloNoLeidas=true&pagina=1&tamanoPagina=20 -> {pagina, tamanoPagina, total, notificaciones: []}. soloNoLeidas opcional false, pagina desde 1, tamaño 1–100 (20), orden creadaEn descendente e id como desempate. Si no hay resultados devuelve 200 con total 0.
- PATCH /api/notificaciones/{id}/leer con X-MediSlot-CSRF: 1, sin body ni Idempotency-Key requerido. Devuelve id, leida:true, leidaEn. Repetir conserva la primera fecha de lectura.

Ejemplo ilustrativo (IDs y datos ilustrativos; usar respuesta real):

~~~json
{
  "pagina": 1,
  "tamanoPagina": 20,
  "total": 1,
  "notificaciones": [
    {
      "id": "NOT-EJEMPLO-PROF-01",
      "tipo": "cita_recuperada",
      "profesionalId": "PROF-01",
      "citaId": "CIT-R-EJEMPLO",
      "creadaEn": "2026-12-21T09:00:00-03:00",
      "leida": false,
      "leidaEn": null,
      "estadoEvento": "agendada",
      "cita": {
        "pacienteId": "PAC-EJEMPLO",
        "pacienteNombreCompleto": "Paciente Ficticio",
        "inicio": "2026-12-17T10:00:00-03:00",
        "fin": "2026-12-17T10:30:00-03:00",
        "estado": "agendada",
        "boxId": "B1",
        "centro": {"id":"CEN-01","nombre":"Centro Médico Aurora Providencia"},
        "especialidad": {"codigo":"3","valor":"Cardiología","alias":"Cardiología"}
      }
    }
  ]
}
~~~

### Seguridad y semántica
Cookies de sesión clínica, exclusivo médico y profesional/centro en la sesión. Además se verifica la asignación actual de la cita. Otro médico recibe lista propia (posiblemente vacía) y 404 al intentar marcar aviso ajeno; así no se confirma su existencia. Secretaria/jefatura 403; no autenticado 401; legacy 404; paginación inválida 400. PATCH exige CSRF. No contiene contacto, hallazgos ni ficha clínica. No implementar filtros de seguridad solo en Angular.

creadaEn y leidaEn son metadatos reales de entrega/lectura, expresados con offset de Santiago. cita.inicio/fin y reloj de negocio conservan la fecha simulada. Así, un reinicio que devuelve el reloj demo al 16 no falsifica la hora real de lectura. estadoEvento es el estado de la cita al originar el aviso; cita.estado es el estado actual.

### Qué genera notificación
- cita_recuperada: se acepta una oferta y se crea la cita de reemplazo.
- cita_cancelada: una transición real a cancelada.
- cita_actualizada: confirmada, llego o no_asistio. El propio cierre médico no genera un aviso redundante.
- cita_creada y cita_reasignada están reservados para futuras operaciones. No existe actualmente endpoint de agendamiento manual ni reasignación; por tanto no se fabrican dichos avisos. Enlazar el mismo mecanismo transaccional cuando esas operaciones existan.
- No se crean avisos al importar el CSV ni se reconstruyen avisos históricos que nunca fueron emitidos. Un rechazo/no contestó tampoco los genera. Reiniciar API conserva avisos y lecturas. Reset explícito autorizado de un conjunto aislado los borra junto con sus citas de demo.

### FE-15
Campana o banner en Mi agenda con noLeidas de resumen. Usar polling moderado mientras la vista está activa y refrescar al entrar/tras marcar leída; no solicitar datos en sesión inválida. Panel con filtros todos/no leídos, estado, lugar, fecha de atención, paciente y motivo; navegar a la fecha de cita.inicio y seleccionar por citaId. No usar creadaEn para seleccionar día de agenda. Al marcar lectura actualizar contador con la respuesta real; manejar carga/vacío/error. No simular persistencia en modo integrado.

### Archivos y pruebas
- DoctorNotification.cs; DoctorNotificationSchema (202612210003); relación con evento y cita, unicidad por evento/profesional; índices de destinatario y pendientes.
- DoctorNotifications.cs: endpoints y mecanismo de emisión, lectura atómica.
- Endpoints.cs y Offers.cs: registrar notificaciones dentro de la transacción de transición/recuperación.
- DemoAuth.cs, MediSlotDbContext.cs, Program.cs, SeedImporter.cs: acceso, modelo, rutas, reset aislado.
- verify-be07-auth.ps1: autenticación, aislamiento, importación/reset sin avisos falsos, cancelación, recuperación replay sin duplicados, no avisar por rechazo, lista/paginación, CSRF, lectura idempotente, contador, persistencia real tras reinicio.
- propose-openapi-v14.ps1 (PowerShell 7) y openapi-v1.4.proposed.json.
- Ejecutar .\backend\verify-be07-auth.ps1 -IncludeClinical -IncludeVisit. Evidencia: PASS de cambios relevantes, persistencia de avisos y timestamps de lectura tras reiniciar API, aislamiento posterior al reinicio, cierre clínico, logout y suite completa BE-07 autenticada; contenedores aislados detenidos. No se efectuó push, merge, deploy ni cambios frontend.
