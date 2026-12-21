# Guía de evaluación y reproducción

## Demo pública: prueba de lectura

URL: https://medislot-build-day.onrender.com. Los perfiles están en el [README](../../README.md). El inicio de sesión y logout crean/revocan sesiones; los flujos de escritura modifican la base compartida. Si solo se desea verificar que el estado original sigue limpio, desde la raíz:

```powershell
.\backend\verify-release-v16-public.ps1
```

Ingresar la contraseña de aplicación documentada, no la de PostgreSQL. Ejecutar una vez en un período sin otros usuarios probando y después de configurar las credenciales de Render. Comprueba salud HTTPS, SPA, CSRF, 13 usuarios y cookies, centro/doctor autorizado, 153 filas originales contra CSV, 12 citas simuladas, listas de espera, cupos y ofertas vacíos, riesgo CA5, acciones de CA4, notificaciones vacías y vista agregada jefatura. No cambia datos de negocio. Si detecta cambios, detenerse y revisar; no resetear automáticamente. Si supera el límite de intentos, esperar la ventana de seguridad. Los límites no deben desactivarse.

## Laboratorio aislado: pruebas automatizadas

Requisitos: PowerShell, Docker Desktop, 10 GB libres recomendados para las compilaciones, Node.js 22/npm y Chrome o Edge para frontend. Desde la raíz:

```powershell
.\backend\verify-be10-regression.ps1 -IncludeVisit -IncludeRateLimit
```

Resultado esperado: PASS de regresión CA1–CA5, concurrencia, contabilidad y flujo autenticado. Las suites crean proyectos Compose independientes; no ejecutarlas si sus puertos de prueba están ocupados. Los volúmenes se conservan para evidencia: no ejecutar `docker volume prune` indiscriminadamente.

Para reproducir también el frontend, levantar una nueva instancia clínica aislada, NO el servicio Render ni un puerto compartido con pruebas de terceros:

```powershell
$env:MEDISLOT_DEMO_PASSWORD='MediSlotDemo-BuildDay-2026!'
$env:MEDISLOT_API_PORT='5097'
$env:MEDISLOT_ALLOW_DEMO_RESET='true'
$env:MEDISLOT_DB_NAME='medislot_eval'
$env:MEDISLOT_AUTH_MODE='clinical'
$project='medislot-eval-' + [Guid]::NewGuid().ToString('N').Substring(0,8)
docker compose -p $project -f backend/compose.yml up --build -d
Invoke-RestMethod http://127.0.0.1:5097/health
Push-Location frontend
npm ci
npm run gen:api
npm run test:ci
Pop-Location
Push-Location tests/e2e
npm ci
$env:MEDISLOT_API_URL='http://127.0.0.1:5097'
npm test
Pop-Location
docker compose -p $project -f backend/compose.yml down
```

Comprobar que health devuelve `ok` antes de iniciar E2E y que no hay un frontend en puerto 4310. La suite E2E reinicia los datos de esta instancia y requiere el secreto local. El modo legacy puede tener un caso omitido en clínico; no contar omitidas como aprobadas. No ejecutar pruebas simultáneas que compartan reloj o BD. Si falla un paso, detenerse, conservar logs y bajar únicamente este proyecto. El laboratorio usa un volumen independiente, sin tocar el servicio ni la base publicada.

## Reproducir los cinco criterios

Los escenarios de prueba existen únicamente cuando el reset de laboratorio está autorizado. Los comandos automatizados preparan estos casos. En el laboratorio, seleccionar escenario correspondiente (o usar la suite existente); no es necesario alterar fechas a mano.

| Paso | Ejecución | Resultado esperado |
|---|---|---|
| CA1 | Preparar CA1; CIT-0068, 17-12 10:00; cancelar con tiempo suficiente, abrir cupo Cardiología. | PAC-022, PAC-014, PAC-031. PAC-070 no se recomienda (otro centro). |
| CA2 | Preparar CA2; cancelar y ofrecer a PAC-022; registrar rechazo. | PAC-014 siguiente; las 2 ofertas quedan guardadas. |
| CA3 | Preparar CA3; reloj simulado 17-12 a las 09:30; cancelar CIT-0068 de las 10:00. | Cancelada, sin cupo liberado. |
| CA4 | Preparar CA4; CIT-0001 del 16-12; intento de no_asistio. | UI sin acción; API 409 TRANSICION_INVALIDA, estado atendida. |
| CA5 | Preparar CA5; abrir CIT-0049 / PAC-052 del 16-12. | Marca riesgo: ausencias 05-10 y 20-11. |
| Extra | Preparar DERMATOLOGIA; cancelar CIT-0088. | PAC-060 excluido por CIT-0086, PAC-061 recomendado. |
| Extra | Aceptar oferta, después abrir agenda y panel de jefatura. | Cita reemplazo creada, misma franja y box; un cupo recuperado; auditar evento. |

La fecha de negocio no es la hora real del evaluador. Volver a iniciar los escenarios solo en el laboratorio. Ver `tests/e2e/criterios.spec.ts` para aserciones exactas.
