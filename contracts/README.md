# Contrato v1.6 - MediSlot Clinical Demo

## Revisión 1.6.0 (BE-12 a BE-20 / FE-10 a FE-16)

Promoción aprobada por Gustavo para la rama candidata local, después de confirmar el frontend 94721b9 y la regresión BE-21. La fuente canónica `openapi.yaml` (JSON válido como YAML, OpenAPI 3.1.0) es una copia exacta de `backend/openapi-v1.6.proposed.json` del commit backend c83e5df. No implica autorización de publicación.

- SHA-256 de la propuesta validada en el worktree backend original (CRLF): AA9606582BD44FB38145DF2CE01A2E9389EB5FF1F359D9AA125DB7D86819B2E0.
- SHA-256 de la propuesta y contrato canónico en el nuevo worktree (LF, normalización por .gitattributes): 44DCA1E72652168F24098A069383F8C58A853DFE79B4B6A2C45FB679E899FCB4. Comparación de texto completa, idéntica al normalizar solo CRLF a LF.
- v1.3: búsqueda paginada de citas por PAC y nombre, nombres y especialidad de profesionales, especialidad de la atención y filtros de estados.
- v1.4: validación temporal de acciones, médicos individuales y avisos persistentes del médico.
- v1.5: secretaria multicentro con sesión única, candidatos aislados por centro y procedencia explícita de citas adicionales simuladas.
- v1.6: actor técnico y nombre/rol resolubles de autoría, historial de transiciones y procedencia; desconocidos permanecen null. No se exponen datos de contacto en la búsqueda.
- Las restricciones de acceso, CSRF, cookies, idempotencia y modo legacy local se conservan. Consultar los handoffs BE-12 a BE-21 en backend/.
- El tipo canónico se regenera en `frontend/src/app/api/esquema.ts` con `npm run gen:api`; se conserva la copia v1.6 ya validada de Claude sin modificar componentes ni lógica Angular. Ambas deben coincidir.


## Revisión 1.2.0 (FE-09 / BE-11)

- GET y POST `/api/citas/{id}/atencion`: consulta y registro de nota final para el médico asignado. POST requiere versión, motivo, hallazgos, resultado, sesión, CSRF e idempotencia; observaciones opcionales.
- Nota final y transición `llego -> atendida` en una transacción; reintentos idénticos no duplican notas. Secretaría no puede cerrar directamente en modo clínico; legacy conserva R1.
- La ficha agrega `visitasRegistradas` (opcional en contrato por compatibilidad v1.1), separada del historial simulado. No se inventan notas para citas importadas atendidas.
- Esquemas `AtencionRegistrada`, `EstadoAtencion`, `RegistroAtencion`. Generación TypeScript validada con openapi-typescript 7.13.0. Docker BE-11 y E2E real FE-09 pendientes; el contrato no certifica publicación en 5088.
- Frontend: `npm run gen:api`, `npm run typecheck`, y E2E real después del arranque de BE-11.


## Revisión 1.1.0 (FE-05–FE-08 / BE-06–BE-10)

Aprobada por Gustavo el 18-12-2026. `openapi.yaml` es la fuente canónica compartida, en JSON válido como YAML. Conserva todas las operaciones y los campos requeridos de v1.0.1.

- Clínica local, puerto 5088: autenticar con `POST /api/auth/login`, consultar `GET /api/auth/me` y cerrar con `POST /api/auth/logout`. La cookie `medislot_session` es HTTP-only; usar el proxy del frontend del mismo origen. Enviar `X-MediSlot-CSRF: 1` en todas las mutaciones. Los endpoints existentes conservan `Idempotency-Key`; el servidor ignora `X-Usuario-Id` como identidad autenticada.
- Regresión local legacy, puerto 5083: conserva las operaciones anteriores con `X-Usuario-Id`. No permite autenticación, agendas médicas privadas ni endpoints de paciente/ficha. Las alternativas de seguridad de las operaciones antiguas existen solo por este modo explícito local. No es un modo de producción.
- Roles clínicos: `secretaria`, `medico`, `jefatura`; la entidad antigua `Usuario` conserva el rol `jefa` para compatibilidad. `SesionUsuario` describe la sesión nueva. Las decisiones de acceso son del servidor, no de los guards de Angular.
- `GET /api/lista-espera?centroId=` lista entradas activas del centro en orden clínico; la identidad de paciente es mínima y nullable en legacy. `GET /api/medicos/me/agenda` filtra el profesional de sesión.
- `GET /api/pacientes/{id}/resumen`, `/asistencias` y `/ficha` devuelven respectivamente datos administrativos, asistencia original y antecedentes clínicos simulados. Solo el médico con relación asistencial puede consultar la ficha. El acceso se audita y la ficha es de solo lectura.
- `Cita` agrega `paciente`, `profesional` y `origen`; `Oferta`, `Candidato` y `Profesional` incorporan identidad administrativa mínima cuando corresponde. Son campos opcionales para conservar las respuestas legacy. Autor desconocido de una cita importada permanece null; la cita recuperada usa el evento de creación real.
- Los campos clínicos simulados están marcados como tales; no constituyen indicaciones médicas reales. No hay datos reales, login corporativo ni RCE integrado.

En frontend, después de recibir esta revisión, ejecutar `npm run gen:api` y `npm run typecheck`; revisar los tipos locales duplicados y mantener los mocks explícitos. El contrato fue parseado, se verificó que las operaciones y propiedades requeridas originales no desaparecieron y se generó TypeScript con `openapi-typescript` 7.13.0 en un archivo temporal. Las 34 pruebas de BE-07/08/09 pasaron sobre el servidor antes de formalizar este archivo; regresión BE-10 y aceptación FE-08 aún pendientes.

## Revisión 1.0.1 (integración FE-02–FE-04)

El reporte incluye `citasPorEstado` con los seis estados y conteos de la misma cohorte de citas (fecha, centro, especialidad). Esto evita consultar una agenda por día para el panel. Los errores de parámetros faltantes y estados inexistentes son HTTP 400 ProblemDetails; una transición entre estados válidos pero prohibida sigue retornando 409. Las rutas sugeridas por escenarios son `/agenda?fecha=...&centro=...&cita=...`. Las demás rutas y campos conservan el contrato v1. Regenerar tipos OpenAPI en el frontend tras integrar esta revisión.

OpenAPI 3.1, serializado como JSON (válido como YAML). Los campos y códigos de estado son fuente compartida. Frontend genera tipos y trabaja con mocks explícitos. Backend implementa el contrato; cualquier discrepancia requiere aprobación del integrador.

Fechas de servidor con offset ISO 8601; reloj de referencia 16-12-2026 12:00, America/Santiago. GET /api/sistema/reloj manda la hora. CA3 se prepara en conjunto demo aislado: CIT-0068, 17-12-2026 09:30; el usuario ejecuta cancelación real y se verifica HTTP 200 sin cupo. CA1 se prepara a las 09:00 o antes. Las rutas demo están deshabilitadas fuera del entorno aislado.

Al aceptar: transacción única revalida oferta, cupo, candidato y conflictos; crea cita agendada con mismo intervalo/box/profesional/centro, conserva cita original cancelada, cierra la oferta y marca recuperado, desactiva entrada de espera; devuelve citaCreada, cupo, oferta, siguienteOferta null. Rechazo/no_contesto crea siguiente oferta pendiente si hay candidato y deja citaCreada null. Si no queda candidato, no crear oferta; mantener cupo libre hasta su expiración. No modificar prioridades por riesgo. No permitir agenda manual. 409 para conflictos reales; cancelación tardía válida retorna 200.

Tipo de consulta de la nueva cita: conservar código del cupo origen como supuesto de prototipo, ya que lista_espera no trae tipo de consulta; documentar limitación. Tipo identificador del paciente proviene de la entrada de espera.

X-Usuario-Id es actor simulado, no autenticación. Idempotency-Key obligatorio en escrituras; misma clave + mismo payload retorna el resultado previo, mismo identificador con otro contenido = 409. Versión requerida en transición de cita. El backend es fuente de acciones permitidas y ranking. Reportar códigos de error estables y correlationId. Evitar que mocks se activen fuera del entorno de desarrollo.

Contrato aprobado para implementación, no verificado todavía contra un servidor existente.
