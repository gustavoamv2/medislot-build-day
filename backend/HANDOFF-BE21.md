# BE-21 — Puertas de publicación MediSlot (21-12-2026)

## Estado al iniciar

- BE-12 a BE-20: pruebas clínicas integradas aprobadas por Gustavo (última imagen `medislot-be07-63e32db4-api:latest`). Implementación BE-20 `3816cd1`, evidencia `cd1da94`. La limpieza de redes aisladas ya pasó en Docker real, sin borrar volúmenes/imágenes.
- Contrato oficial `contracts/openapi.yaml`: no se cambia sin aprobación de Gustavo y coordinación con Claude. Candidato `backend/openapi-v1.6.proposed.json` (BE-12 a BE-20).
- Rama backend `feat/codex-backend`; rama frontend `feat/claude-frontend`; publicación existente `release/render`. No ejecutar `prepare-render-release.ps1`: ese script era para crear una rama/worktree que ahora existen. No push, merge ni deploy desde este bloque.

## Puerta 1: regresión backend local

Antes, comprobar espacio libre y asegurarse de que los puertos 5081/5082/5084/5086/5087/5089/5091/5092 están libres. Usar `cleanup-test-networks.ps1` si hay redes de test detenidas, primero vista previa y luego `-Apply`; nunca `down -v`. API 5088 y base de integración se mantienen intactas.

```powershell
.\backend\verify-be21.ps1
```

El script orquesta:

1. Contrato candidato OpenAPI 3.1 v1.6: referencias y rutas clave; generación real de tipos TypeScript con la dependencia existente de Claude, resultado temporal (no modifica frontend). Comprobación local ejecutada con éxito con `openapi-typescript 7.13.0`, 264 refs, tipos generados.
2. BE-01 a BE-11 + BE-12 a BE-20: original CA1–CA5, ranking, concurrencia 200/409, idempotencia, métricas, perfil clínico, búsqueda, filtros, especialidad, acceso, CSRF, 10 médicos, centro y actor. Añade comprobación del límite real: 30 solicitudes por ventana, 429 `DEMASIADOS_INTENTOS`, ni contraseña válida puede eludir el límite y las rechazadas no crean sesión. No cambia configuración de seguridad.
3. `verify-be21-upgrade.ps1`: crea una BD aislada con la imagen BE-18 previamente validada, cancela/recupera una cita y marca una notificación leída; actualiza a la imagen BE-20 sin tocar el contenedor PostgreSQL. Comprueba digest de importación, migración, 153 citas originales más recuperación, 12 nuevas CEN-02, sesión previa, actor histórico y aviso/leído persistidos, restart sin duplicados. Imágenes locales obligatorias: BE-18 `medislot-be07-10e6a693-api:latest`, BE-20 `medislot-be07-63e32db4-api:latest`. Parámetros permiten indicar imagen previa/candidata validada. Nada se descarga.
4. `verify-be21-hosted-tls.ps1`: entorno aislado local, API en modo HostedDemo/Production, PostgreSQL 16 con certificado efímero y HBA que rechaza conexiones no TLS, contraseñas aleatorias de proceso (no Git), API solo loopback, `pg_stat_ssl` comprueba conexiones cifradas activas. Comprueba auth, cookie Secure/HttpOnly/SameSite Strict, CSRF, multicentro, prohibición de reset y logout. En HTTP loopback se envía explícitamente cookie Secure solo para el test de lógica detrás de proxy; no prueba HTTPS externo ni desactiva controles. No es un build Angular ni un despliegue Render. Si la imagen postgres local carece de `openssl`, debe documentarse como bloqueo y corregirse antes de afirmar PASS.

Cada proyecto libera sus redes y contenedores al terminar; conserva volúmenes de evidencia e imágenes. No borrar nada asociado a integración. Los scripts se pueden ejecutar por separado si el espacio es limitado (`verify-be10-regression.ps1 -IncludeVisit -IncludeRateLimit`, upgrade y hosted TLS).

## Puerta 2: integración con Claude

1. Gustavo ejecuta `../reiniciar-medislot-5088-validado.ps1` desde el worktree backend para usar imagen BE-20. Smoke debe comprobar ambas agendas, búsqueda real, especialidad, médico nominal, notificaciones, historial de estados y misma PostgreSQL. No se realiza el restart desde Codex (Docker denegado).
2. Claude confirma integración real sin mocks de búsqueda, selector de fecha, nombre/especialidad, acciones permitidas, cuentas nominales, notificaciones persistentes, selector de centros y campos de autor/procedencia. Ejecuta unitarias/E2E/axe, reporta commit y skips justificados. Consumir candidato v1.6; no generar sobre contrato canónico antiguo mientras se integra. Nunca pasar credenciales hosted al frontend.

Inspección Git de solo lectura: `feat/claude-frontend` está en `7b2df17` (E2E BE-12–BE-15) y su worktree tiene cambios no confirmados relacionados con notificaciones FE-15 y contrato. No intervenir en esos archivos ni usar esa rama como candidata hasta que Claude confirme su commit y pruebas. `release/render` permanece en `5aab4ab`.

## Puerta 3: candidato de release y build alojado (requiere autorización de coordinación)

Gustavo aprueba promoción del contrato canónico v1.6.0 idéntico en los worktrees, coordinando con Claude; revisar commits, conflictos, archivos compartidos y git status. Preparar una rama candidata nueva desde `release/render` (no sobrescribir la rama existente), integrar backend y frontend únicamente tras aprobación explícita; verificar el build completo `Dockerfile.hosted`, tipos generados con el contrato aprobado, página Angular servida en mismo origen, smoke local con TLS DB y seguridad hosted. Comprobar que el build no contiene secretos ni registros reales. Registrar hashes exactos.

## Puerta 4: publicación (requiere autorización explícita)

Solo después de las puertas anteriores aceptadas: revisar diff y migraciones, respaldo o snapshot de la base existente según capacidad del servicio, aprobar rama/commit exactos y estrategia de rollback. Actualizar `release/render` e iniciar push/deploy únicamente con autorización expresa. Validar URL HTTPS real: health, cookie Secure, auth/CSRF, aislamiento de centros/médicos, búsqueda, especialidad, notificaciones, recuperación y autoría. No hacer reset en Render ni desactivar controles. Verificar conexión PostgreSQL TLS; si no hay acceso al entorno real, ese smoke sigue pendiente. No publicar secretos ni ejecutar acciones clínicas con datos reales.

**Evidencia final (21-12-2026, ejecución de Gustavo): puerta 1 aprobada.** El resultado final de `verify-be21.ps1` fue `PASS: BE-21 local backend release gates: regression, security, migration, contract and hosted-mode database TLS.`; el script ejecuta las puertas en secuencia con detención ante error. El smoke alojado aislado `medislot-be21-hosted-c281c4c8` confirmó arranque/migraciones, health, cabecera anti-indexación, 401 anónimo, CSRF, cookie Secure/HttpOnly/SameSite Strict, agenda CEN-02, reset deshabilitado, conexiones PostgreSQL cifradas activas con cero conexiones no cifradas, logout y limpieza de red al finalizar. Los resultados de los sub-bloques previos se respaldan por el PASS agregado comunicado por Gustavo. Se mantienen las verificaciones estáticas previas (264 referencias resueltas, openapi-typescript 7.13.0 en Windows PowerShell 5.1, Compose config válido).

**Puerta 2, API aprobada:** Gustavo ejecutó el helper de reinicio 5088 con la imagen `medislot-be07-63e32db4-api:latest`; resultado `PASS: API 5088, validated image, same PostgreSQL, named doctor, search, visit specialty, notifications, multicenter secretary and BE-20 audit projection.` PostgreSQL y contraseña existentes conservados, solo se recreó API de integración. Pendiente la aceptación frontend de Claude: último commit `7b2df17`, cambios FE-15 y contrato aún sin confirmar. Contrato canónico de ambos worktrees versión 1.2.0; propuesta 1.6.0 aún no promovida. Puertas 3–4 requieren coordinación y autorización expresa. No hubo merge, push ni despliegue Render; smoke TLS local no es comprobación externa de HTTPS Render ni de build Angular unido al API.

## Autorización de coordinación (21-12-2026)

Gustavo autorizó promover el contrato canónico v1.6.0 y preparar una rama candidata local **una vez que Claude confirme sus pruebas**. La autorización no comprende push, actualización de release/render ni despliegue.

Inspección posterior: backend limpio en 4495389; frontend todavía en 7b2df17, con cambios pendientes en notificaciones, contrato y pruebas. No se cumple aún la condición de integración. No modificar el worktree de Claude ni reemplazar el contrato compartido durante esta etapa.

La candidata debe partir de release/render (5aab4ab), preservando sus correcciones de arranque alojado y diagnóstico (5aab4ab) y de aislamiento E2E en CI (946dcdb). Estas correcciones no están presentes en la rama backend. Revisar los solapamientos de Program.cs, scripts de prueba, CI y contrato al integrar, sin descartar cambios de ninguna de las dos ramas. Verificar el SHA-256 de la propuesta aprobada (AA9606582BD44FB38145DF2CE01A2E9389EB5FF1F359D9AA125DB7D86819B2E0), confirmar el commit y las pruebas finales de Claude, comprobar los worktrees limpios y validar el build alojado completo antes de solicitar autorización de publicación.
