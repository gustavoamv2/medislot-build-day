# BE-20 — Autoría consistente y procedencia verificable

Base: BE-19, commit `2ab264e`, regresión documentada `d057132`. Contrato candidato v1.6.0, API integración 5088 una vez validada y actualizada por Gustavo. No se altera el contrato compartido ni Angular.

## Modelo uniforme de actor

En modo clínico, los DTO enriquecidos usan el mismo objeto:

```json
{
  "usuarioId": "SEC-DEMO-01",
  "nombreCompleto": "Daniela Montes Rojas",
  "rol": "secretaria"
}
```

El ID procede del evento, oferta, recordatorio o atención persistido; el nombre y el rol son los del catálogo de identidades vigente (no un snapshot histórico). El catálogo legado de actores es respaldo si no hay identidad clínica. Si un dato no se puede resolver, `nombreCompleto`/`rol` son null; no inventar personas. Rol legado `jefa` se normaliza a `jefatura`. El ID técnico existente nunca se elimina. Las escrituras siguen usando la sesión autenticada, no `X-Usuario-Id` ni otra identidad indicada por el cliente.

## Campos nuevos (aditivos, sin endpoints nuevos)

| Respuesta existente | Campo | Significado |
|---|---|---|
| Cita, en agenda y respuesta de transición/recuperación | `origen.creadaPor.rol` | Autor real de creación si hay evidencia |
| Cita | `historialEstados: EventoEstadoCita[]` | Eventos de estado persistidos: creación, confirmación, cancelación, llegada, inasistencia, atención |
| Cupo | `liberadoPor: ActorIdentidad` | Actor de la cancelación que originó el cupo, si existe evento |
| Oferta | `actor`, `actorRespuesta` | Actor de creación y registro de respuesta; puede ser distinta secretaria |
| Atención registrada, también en ficha | `actor` | Identidad de quien registró la atención según `ClinicalVisit.ActorId` |
| Recordatorio | `actor` | Identidad de quien registró el resultado; ausente si pendiente |

Ejemplo de detalle de cita recuperada (ilustrativo):

```json
{
  "origen": {"tipo":"recuperada","creadaEn":"2026-12-17T09:00:00-03:00","creadaPor":{"usuarioId":"SEC-DEMO-01","nombreCompleto":"Daniela Montes Rojas","rol":"secretaria"}},
  "historialEstados": [
    {"id":"evento-uno","desde":"creada","hacia":"agendada","ocurridaEn":"2026-12-17T09:00:00-03:00","actor":{"usuarioId":"SEC-DEMO-01","nombreCompleto":"Daniela Montes Rojas","rol":"secretaria"},"correlationId":"correlacion-ejemplo"}
  ]
}
```

`historialEstados` se ordena por la secuencia de transiciones permitidas, con fecha e ID como desempate: el reloj de negocio puede registrar varias acciones a la misma hora o retroceder al reiniciar la demo. El timestamp del evento se presenta sin reescribirlo. Los eventos llevan ID y correlationId técnico para trazabilidad. No contiene notas clínicas; el historial se limita a las citas que cada sesión ya puede consultar. Secretaría no adquiere acceso a fichas clínicas; jefatura conserva informes agregados y su historial de ofertas con actor del personal, sin enriquecimiento de identidad del paciente. No se abre la tabla de auditoría de accesos clínicos a usuarios sin autorización.

## Procedencia y compatibilidad

- `data/agenda.csv` contiene fecha/hora de atención, especialidad, profesional, paciente, estado y otros datos operacionales, pero no fecha/autor de agendamiento. No utilizar fecha de cita, importación o reinicio como fecha de creación. `origen.tipo=importada`, `creadaEn=null`, `creadaPor=null` cuando no existe evento. El historial puede estar vacío; ausencia de evidencia no significa que no hayan ocurrido acciones históricas fuera de MediSlot.
- Fixtures BE-19: `origen.tipo=simulada`, mismos null sin eventos reales. Las citas recuperadas mantienen su autoría verificable.
- `actorId`, `actorRespuestaId`, `profesionalNombre`, timestamps previos y demás campos permanecen. En legacy los campos nuevos opcionales se omiten; las respuestas idempotentes ya guardadas antes de BE-20 no se reescriben. Un GET posterior obtiene la proyección enriquecida actual.
- No se necesita migración: `AppointmentEvents`, `Offers`, `OfferEvents`, `ClinicalVisits`, `Reminders` y `ClinicalAccessEvents` ya guardan el ID técnico. La auditoría de accesos clínicos continúa enlazando a `DemoUsers`; no agregamos una pantalla/endpoint de auditoría global ni cambiamos su política.

## Claude

En el historial de ofertas utilizar `actor.nombreCompleto` y `actorRespuesta.nombreCompleto`; representar nombre y rol de forma consistente con `origen.creadaPor`. Ante null o campo ausente (replay antiguo), mostrar ID técnico si existe, o «No disponible»; no adivinar a partir del usuario actual. Mostrar eventos de estado en detalle de cita y el actor del cierre en la ficha de atención. El buscador BE-12 conserva su proyección mínima. No cambiar permisos ni rutas.

## Verificación

`./backend/verify-be07-auth.ps1 -IncludeClinical -IncludeVisit` comprueba: actor persistido en cancelación y liberación, oferta/aceptación por secretarias distintas, encabezado de actor falsificado ignorado, procedencia real de recuperación, ausencia de historia inventada, llegada y cierre con identidad y rol, recordatorio, auditoría por FK, aislamiento, idempotencia y persistencia. La prueba de CA2 sigue requiriendo PAC-014 tras rechazo de PAC-022.

Generación: `pwsh -File backend/propose-openapi-v16.ps1` (salida JSON; guardar como `backend/openapi-v1.6.proposed.json`). Verificación estática (21-12-2026): JSON 1.6.0 generado, 264 referencias de esquemas resueltas, sintaxis de ambos scripts PowerShell válida, `git diff --check` sin errores. Docker sigue denegado al proceso Codex y no hay SDK .NET local, por lo que compilación y pruebas HTTP están pendientes de ejecución por Gustavo. No declarar BE-20 validado ni reiniciar API 5088 con una imagen no probada.

Actualización 21-12-2026: compilación Docker ejecutada por Gustavo terminó correctamente (imagen `medislot-be07-a509cb04-api:latest`), pero la suite no arrancó por agotamiento de subredes del motor Docker (`all predefined address pools have been fully subnetted`). No se ejecutaron las pruebas HTTP de esa sesión. Los scripts aislados BE-02 a BE-07 ahora usan `docker compose down` sin flags destructivos para liberar sus redes al terminar, conservando volúmenes e imágenes. Para ejecuciones antiguas, `./backend/cleanup-test-networks.ps1` muestra los proyectos de verificación detenidos elegibles; `-Apply` elimina únicamente sus contenedores detenidos y redes Compose predeterminadas, nunca volúmenes ni imágenes. Repetir la suite después de liberar redes; no se modifica integración 5088.

**Validación integrada aprobada (21-12-2026):** tras liberar 26 redes y 52 contenedores detenidos con el script corregido para PowerShell 5.1, Gustavo ejecutó nuevamente `verify-be07-auth.ps1 -IncludeClinical -IncludeVisit`. Imagen `medislot-be07-63e32db4-api:latest`. Se registró `PASS: BE-20 normalized attribution, provenance and persisted audit.`; la suite confirmó médico real frente a actor falsificado, cierre idempotente, historia de eventos sin duplicados, nota persistida, especialidad, notificaciones y logout. El cierre `down` liberó la red del proyecto sin eliminar el volumen. Regresión legacy, migración desde BE-18 y hosted-mode TLS forman parte de BE-21.
