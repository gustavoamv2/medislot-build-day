# BE-19 — Segundo centro y secretaria multicentro

Base: BE-18 (`aba8ed5`). Implementación clínica; la publicación y la aprobación del contrato compartido están pendientes.

## Autorización

- `secretaria.demo` / `SEC-DEMO-01` (Daniela Montes Rojas): Providencia (`CEN-01`) y Ñuñoa (`CEN-02`) en una misma sesión. Puede consultar y operar en ambos centros.
- `secretaria2.demo` / `SEC-DEMO-02`: solo Providencia. No puede ampliar el acceso cambiando un parámetro, un header o el ID de un recurso.
- Médicos: un profesional y un centro. Nuevos médicos ficticios de Ñuñoa: `PROF-09` / `medico.tomas.soto` (Tomás Soto Araya, Cardiología) y `PROF-10` / `medico.isabel.campos` (Isabel Campos Vidal, Medicina interna). Misma contraseña demo configurada, hashes individuales.
- Jefatura mantiene su ámbito original CEN-01 y no obtiene acceso a agendas individuales.
- La identidad del actor no cambia con el centro. La autorización se comprueba por sesión y por recurso persistido. No se usa el header X-Usuario-Id en modo clínico. No hay estado de centro global compartido entre pestañas.

## Integración Angular (API 5088)

`POST /api/auth/login` y `GET /api/auth/me` ya tenían `centros: [{id,nombre}]`; ahora pueden devolver dos centros para Daniela. `GET /api/catalogos` devuelve el catálogo de todos los centros autorizados; opcionalmente `?centroId=CEN-02` lo acota. Usar `centroId` de profesionales y boxes para filtrar sus selectores; identificadores de box como B1 se repiten entre centros. Clave de box: `(centroId,id)`.

En el selector superior, conservar una única sesión y actualizar consultas al centro seleccionado, limpiando selección de profesional/box/cita anterior, lista de espera y filtros dependientes. Ejemplos:

```http
GET /api/agenda?fecha=2026-12-16&centroId=CEN-02
GET /api/citas/buscar?q=PAC-901&centroId=CEN-02
GET /api/lista-espera?centroId=CEN-02
GET /api/cupos?fecha=2026-12-16&centroId=CEN-02
GET /api/pacientes/PAC-901/resumen?centroId=CEN-02
```

Sin `centroId`, búsqueda conserva el ámbito primario (CEN-01 para Daniela); resumen administrativo/asistencias permite relaciones en cualquiera de los centros autorizados. Para mutaciones por ID (transiciones, ofertas y recordatorios) se infiere centro del objeto persistido. Si se proporciona también `centroId`, debe coincidir. Centro no autorizado o duplicado: 403 `ACCESO_DENEGADO`. Sin sesión: 401; escritura sin CSRF: 403. Médicos y jefatura conservan los permisos anteriores. `GET /api/secretarias` retorna una fila por centro autorizado, mismo ID; admite filtro opcional de centro.

En respuestas de agenda `origen.tipo` añade `simulada` para las citas suplementarias (autor y fecha desconocidos, ambos null). Angular debe mostrar "Demo simulada" y no presentar estos registros como importados ni fabricar información. `importada` y `recuperada` conservan su significado.

## Fixtures y migración

Se reutiliza el segundo centro ficticio del CSV `centros.csv` (Ñuñoa), así como sus dos entradas de espera originales. `SecondaryCenterDemo` añade solo en modo clínico 2 profesionales, 2 boxes, 14 pacientes totalmente ficticios, 12 citas (4 por día, 16–18 diciembre 2026) y 2 entradas de lista de espera. Los identificadores nuevos de pacientes son PAC-901 a PAC-914 y citas CIT-DEMO-C02-001 a 012. No se crea historial clínico ni procedencia inventada. Recibo independiente `clinical-secondary-center-v1`; no sobrescribe cambios al reiniciar. Un reset de demo aislado vuelve al conjunto base. No se modifican fuentes `data/` ni las reglas CA1–CA5. El modo legacy conserva el dataset original de las pruebas.

Migración `202612210004_SecretaryCenterGrantSchema`: tabla `SecretaryCenterGrants` con clave compuesta usuario/centro y FK a identidad. Como en `DemoUsers`, no usa FK al catálogo reiniciable; Gate valida presencia del centro en catálogo vigente en cada solicitud. La concesión explícita está en el seed de identidades de la demo, se conserva en reset y restart. No hay endpoint público para otorgar permisos.

## Validación

`backend/verify-be07-auth.ps1 -IncludeClinical -IncludeVisit` incorpora regresión BE-19: login multicentro, catálogo, agendas, búsqueda, listas de espera, perfil administrativo, cuentas de los diez médicos, centro manipulado, actor falsificado, recuperación en Ñuñoa y notificaciones aisladas, restart y reset de fixtures. Mantiene casos originales de Providencia y CA2. Verificar también `backend/verify-be10-regression.ps1` para CA1–CA5 y legado.

Contrato candidato: `backend/openapi-v1.5.proposed.json`, generado por PowerShell 7 con `backend/propose-openapi-v15.ps1`. Compartido `contracts/openapi.yaml` sin cambios. No publicar ni actualizar la API de integración antes de validar las pruebas.

Verificación local estática (21-12-2026): sintaxis PowerShell de suite y generador correcta, 255 referencias del contrato resueltas, IDs de fixtures sin colisiones con los CSV, conteos originales comprobados (153 citas, 38 esperas CEN-01, 396 asistencias, 8 profesionales). **Validación integrada aprobada (21-12-2026):** Gustavo ejecutó `verify-be07-auth.ps1 -IncludeClinical -IncludeVisit`, imagen `medislot-be07-a28c3a05-api:latest`, PostgreSQL aislado. Compilación, migraciones de base nueva, diez identidades y hashes, aislamiento por centro y profesional, recuperación en Ñuñoa, persistencia al reiniciar, reset autorizado, CA2, fichas clínicas, BE-16 y BE-18 finalizaron con PASS. Queda pendiente la regresión legacy completa y el smoke de migración sobre la base existente de integración 5088. Docker y SDK no son accesibles para el proceso Codex; la evidencia corresponde a ejecución del usuario. No se realizó despliegue.
