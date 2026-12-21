# MediSlot · frontend

Angular 19 standalone, Angular CDK y CSS propio. Requiere Node 20.11+, 22 o superior.

```powershell
npm ci
npm start
```

| Comando | Uso |
|---|---|
| `npm start` | Desarrollo con mocks, en http://localhost:4200 |
| `npm run start:api` | Desarrollo contra el API real, sin mocks. Reenvía `/api` y `/health` a `MEDISLOT_API_URL` (por defecto `http://localhost:5000`). Ejemplo: `$env:MEDISLOT_API_URL="http://127.0.0.1:5083"` |
| `npm run build` | Compilación de producción, sin mocks |
| `npm run test:ci` | Pruebas unitarias en Chrome sin ventana |
| `npm run typecheck` | Revisión de tipos |
| `npm test` en `tests/e2e` | Pruebas de punta a punta contra el API real; ver `tests/e2e/README.md` |
| `npm run gen:api` | Regenera `src/app/api/esquema.ts` desde `contracts/openapi.yaml` |
| `npm run gen:fixtures` | Regenera `src/app/mocks/fixtures.json` desde `data/` |

## Organización

- `src/app/api`: tipos generados, cliente HTTP y traducción de errores.
- `src/app/core`: sesión demo, reloj del servidor, fechas y etiquetas.
- `src/app/mocks`: interceptor y fixtures de desarrollo.
- `src/app/paginas`: una carpeta o archivo por sección.

## Mocks

Solo `environment.development.ts` importa el interceptor, así que las compilaciones de integración y producción no lo contienen. La interfaz muestra «Sin servidor: datos de prueba locales» cuando está activo.

Simula la lectura de secretarías, catálogos, reloj, agenda, cupos, reporte y lista de espera, y los cambios de estado de una cita. Los cambios viven en memoria: recargar la página vuelve a los datos originales. Cualquier otra ruta responde 501 `MOCK_NO_IMPLEMENTADO`: candidatos, registro de ofertas, recordatorios y escenarios demo necesitan `npm run start:api`.

El riesgo, las acciones permitidas y la regla de 60 minutos están imitados solo para usar la pantalla; no sirven como evidencia de que el backend cumple las reglas.

`esquema.ts` y `fixtures.json` son archivos generados: no se editan a mano.

### Lista de espera

`GET /api/lista-espera?centroId=` es parte del contrato v1.1. Con sesión clínica cada entrada trae la identidad ficticia del paciente y la tabla enlaza a sus datos; el mock la responde desde `data/lista_espera.csv` en el orden de la fuente. Si un servidor anterior responde 404, la sección lo informa sin mostrar datos de reemplazo. La pantalla nunca reordena: la prioridad la calcula el servidor.

## Sistema visual (Clinical Demo v1.1)

Identidad propia de MediSlot inspirada en una estética sanitaria institucional azul, violeta y blanca. No usa logotipos ni copia la interfaz de ninguna institución. Los tokens están en `src/styles.css`:

| Token | Valor | Contraste sobre blanco |
|---|---|---|
| `--azul` | `#1463b6` | 6,0:1 |
| `--azul-profundo` | `#10477e` | 9,4:1 |
| `--violeta` | `#702787` | 9,0:1 |
| `--texto` | `#263347` | 12,8:1 |
| `--texto-suave` | `#56627a` | 6,1:1 |
| `--peligro` | `#b3261e` | 6,5:1 |

- Tipografía Montserrat autoalojada (`@fontsource-variable/montserrat`, licencia OFL), sin pedir nada a servicios externos.
- Clases reutilizables: `.encabezado` (título con filete violeta), `.tarjeta`, `.tabla`, `.insignia-*`, `.estado-*` y `.cupo-*` (texto, icono y color: el estado nunca depende solo del color), `button.principal`, `button.peligro`, `button.sutil`.
- `app-icono` dibuja iconos propios de trazo, ocultos a lectores de pantalla porque siempre acompañan un texto.
- Capturas en `docs/capturas/fe-05/`, tomadas contra el API real de demo (1440, 768 y 375 px).

## Sesión y perfiles (FE-06)

El servidor es la autoridad. La app pregunta `GET /api/auth/me` al iniciar y actúa según la respuesta:

| Respuesta | Modo | Qué hace la app |
|---|---|---|
| 200 | Clínico, con sesión | Usa la sesión del servidor (cookie httpOnly) para el nombre, el rol, los centros y el menú. |
| 401 | Clínico, sin sesión | Lleva a `/login?volver=<sección>`. |
| 404 | Contrato v1.0.1 (puerto 5083) | Conserva el selector "Usuario demo" y lo declara: "Servidor sin autenticación (contrato v1.0.1)". |
| Red o 5xx | — | Muestra el error con "Reintentar". Nunca inventa una sesión ni cae a datos simulados. |

- **Perfiles y menú:** Secretaría ve Agenda, Lista de espera, Cupos liberados y Recordatorios. Médico ve Mi agenda. Jefatura ve el Panel de jefatura. "Escenarios demo" aparece solo con el permiso `demo:reset`.
- **Guardas** (`core/acceso.ts`): ordenan la navegación. Una sección ajena lleva a `/sin-permiso`. El servidor sigue respondiendo 403 en cada endpoint.
- **401 del API** con la sesión abierta: la sesión local se olvida y la app vuelve al ingreso con "Tu sesión terminó". **403**: la sesión se mantiene y la pantalla explica que falta permiso.
- **Mutaciones:** llevan `X-MediSlot-CSRF: 1`, que es lo que exige el API clínico de Codex.
- **Nada se guarda en el navegador:** ni contraseña ni token, en localStorage o sessionStorage. La contraseña se borra del formulario después de cada intento.
- **Datos de prueba locales** (`ng serve`): los perfiles `secretaria.demo`, `medico.demo` y `jefatura.demo` usan la contraseña `demo` y se listan en la pantalla de ingreso. Esto existe solo en desarrollo y no queda en el build de producción. Recargar la página reinicia los datos y la sesión simulada.

### E2E de sesión contra el API real

```powershell
cd tests/e2e
$env:MEDISLOT_DEMO_PASSWORD = '<contraseña de prueba configurada al levantar el API clínico>'
npx playwright test -c playwright.clinica.config.ts
```

Esto corre `sesion.spec.ts` y `clinica.spec.ts` contra el puerto 5088, o el que indique `MEDISLOT_API_URL`. No reinicia datos. Sin `MEDISLOT_DEMO_PASSWORD`, las pruebas que necesitan ingresar se omiten y lo dicen. La suite de criterios (`npx playwright test`) sigue apuntando al API legado de 5083.

Las capturas están en `docs/capturas/fe-06/`.

## Gestión clínica (FE-07)

Toda la información de pacientes es ficticia. La app separa dos fuentes y siempre dice cuál muestra:

- **Historial original del desafío:** solo fecha y resultado de asistencia (`fuente: original`). Nunca se le atribuye médico ni diagnóstico.
- **Información clínica simulada:** antecedentes, alergias, medicamentos, atenciones y exámenes (`fuente: simulada`). Cada elemento lleva la marca "Simulada".

| Ruta | Perfiles | Endpoint | Qué muestra |
|---|---|---|---|
| Panel de cita en `/agenda` | Secretaría | `GET /api/agenda` | Paciente, médico tratante, origen de la cita, fecha y autor del agendamiento. Si falta un dato dice "No disponible". |
| `/pacientes/:id` | Secretaría, médico | `/api/pacientes/{id}/resumen` y `/asistencias` | Datos personales y administrativos e historial original. |
| `/mi-agenda` | Médico | `GET /api/medicos/me/agenda` | Agenda propia, solo lectura. El servidor filtra por el profesional de la sesión. |
| `/pacientes/:id/ficha` | Solo médico | `/api/pacientes/{id}/ficha` | Ficha demostrativa en pestañas: resumen, atenciones simuladas, asistencia original, y antecedentes y resultados. |

- **El servidor decide el acceso.** Un 403 (paciente o ficha fuera del ámbito) se explica sin mostrar datos. La guarda de Angular solo evita navegar a secciones ajenas.
- **Una lista vacía no es un dato clínico.** La ficha dice "Sin registros simulados en este ejemplo" y nunca "sin alergias".
- **Compatibilidad:** si la cita no trae `paciente`, el panel conserva la vista del contrato v1.0.1.
- **Pestañas accesibles:** siguen el patrón WAI-ARIA (flechas, Inicio y Fin). La asistencia original se pide solo al abrir su pestaña.
- **Mock de desarrollo** (`mocks/clinica-simulada.ts`): genera nombres, contacto (`example.invalid`) y fichas deterministas a partir del código del paciente. Imita las reglas de acceso del servidor solo para usar la pantalla; no sirve como evidencia.

Las capturas están en `docs/capturas/fe-07/`.

## Calidad e integración (FE-08)

- **Contrato v1.1:** `api/modelos.ts` usa solo tipos generados desde `contracts/openapi.yaml` (`npm run gen:api`); ya no hay tipos propuestos a mano.
- **Accesibilidad y diseño adaptable:** `tests/e2e/calidad-clinica.spec.ts` entra con cada perfil y revisa con axe (WCAG 2.2 AA y buenas prácticas) cada sección a 1440, 768 y 375 px, sin desborde horizontal.
- **Autoridad del servidor:** la misma suite comprueba contra el API que secretaría recibe 403 en la ficha y que jefatura recibe 403 en datos de pacientes y en la agenda médica.
- **Estilos de accesibilidad del CDK** (`a11y-prebuilt.css`): el aviso de cambio de sección queda solo para lectores de pantalla.

```powershell
cd tests/e2e
$env:MEDISLOT_DEMO_PASSWORD = '<contraseña de prueba del API clínico>'
npx playwright test -c playwright.clinica.config.ts
```

Las capturas contra el API real (puerto 5088) están en `docs/capturas/fe-08/`.

## Registro de atención (FE-09)

Consume BE-11 del contrato OpenAPI v1.2.0 (`GET` y `POST /api/citas/{id}/atencion`, y `visitasRegistradas` en la ficha).
Los tipos se generan con `npm run gen:api`; ya no hay tipos provisionales.

- **Mi agenda:** una cita en «Llegó» muestra «Registrar atención»; una cita atendida muestra «Ver atención».
- **`/mi-agenda/citas/:id/atencion` (solo médico):** identificación del paciente, el médico y la cita; accesos a la
  ficha y a sus antecedentes (`?pestana=antecedentes`); formulario con motivo de consulta, hallazgos, resultado
  (obligatorios) y observaciones (opcional), con contador y los límites del handoff (1000/4000/2000/2000).
- **Guardar y finalizar atención:** pide confirmación y hace `POST /api/citas/{id}/atencion` con `version`,
  `Idempotency-Key` y CSRF. El servidor guarda una sola nota y deja la cita atendida en la misma operación.
  Un reintento tras perder la conexión usa la misma clave; un 409 se explica y se vuelve a leer el estado.
- **Después:** confirmación anunciada al lector de pantalla y la nota en modo lectura. No hay borradores ni edición.
- **Ficha:** la pestaña de atenciones muestra «Registradas en MediSlot» (`visitasRegistradas`) aparte del historial simulado.
- Una cita atendida importada sin nota dice que no hay nota; nunca se inventa una.

El mock de desarrollo replica BE-11 (solo el médico de la cita, 400 por largo, 409 por versión, estado o segunda nota).
`tests/e2e/atencion.spec.ts` corre contra el API clínico: registra la nota, comprueba que persiste al recargar,
que una segunda nota da 409, que una cita importada no inventa nota y que secretaría y jefatura reciben 403.
Capturas contra el API real (5088) en `docs/capturas/fe-09/`.

## Filtros, buscador y encabezado de atención (FE-10 a FE-12)

- **FE-10, agenda:** las tarjetas Agendada, Confirmada, Llegó, Atendida, Cancelada y No asistió son botones (`aria-pressed`). Pulsar una muestra solo ese estado; pulsarla otra vez quita el filtro. Se combinan con fecha, especialidad, profesional y box. Los contadores siempre cuentan todas las citas del día con los demás filtros, y un aviso para lectores de pantalla dice cuántas citas quedan. Mi agenda no tiene tarjetas de estado, por eso no cambia.
- **FE-11, `/pacientes` (secretaría y médico):** busca por código PAC, nombre o apellido con `GET /api/citas/buscar?q=&centroId=&pagina=&tamanoPagina=20` (BE-12). Coincidencia parcial, sin distinguir mayúsculas ni tildes, sin fechas implícitas: cubre toda la agenda autorizada del centro elegido. Espera 300 ms tras la última tecla, pide al menos 2 caracteres, cancela la consulta anterior y pagina de a 20. Tiene estados de carga, error con reintento y sin resultados. La secretaría abre la cita en su agenda; el médico abre su atención. El alcance lo decide el servidor: Angular no filtra nada por seguridad. El resultado no trae versión ni acciones, así que nunca se usa para cambiar una cita.
  - Tipos en `src/app/api/esquema-v13.ts`, generados de la propuesta v1.3 de Codex (`npx openapi-typescript ../../medislot-codex/backend/openapi-v1.3.proposed.json -o src/app/api/esquema-v13.ts`). `contracts/openapi.yaml` sigue en v1.2.0 hasta que Gustavo apruebe la v1.3.
- **FE-12, registrar atención:** el encabezado muestra paciente, código PAC, médico tratante, especialidad, centro médico, fecha de atención y estado. Con el API v1.3 la especialidad llega en la atención (BE-13). Centro, hora y, con un API v1.2, la especialidad vienen de la cita en `GET /api/medicos/me/agenda` del día (`?fecha=`, que mi agenda, la ficha y el buscador pasan en el enlace). Si la cita no aparece, el campo dice «No disponible»; nada se escribe en el componente.
- **FE-13, Mi agenda:** día anterior, Hoy, día siguiente e «Ir a una fecha», con el mismo selector que la agenda de secretaría. Hoy sale del reloj del servidor. Usa `/api/medicos/me/agenda`.
- **FE-14, agenda de secretaría:** cada columna muestra el nombre completo y la especialidad del profesional; el código PROF y el box quedan como dato secundario. El nombre viene de la cita o de `/api/catalogos`; si el servidor no lo entrega, se muestra el código.
- **FE-15, avisos de citas:** `core/avisos-citas.component.ts` muestra el contador de citas nuevas o reasignadas, las pendientes de revisión y el enlace a cada cita en su fecha. **No está montado** y no hay datos simulados: espera BE-18 (persistencia y endpoints de notificaciones).
- **FE-16, cambios de estado:** el panel de la cita solo ofrece lo que el servidor permite en `accionesPermitidas` y, para secretaría, solo confirmar, cancelar, registrar llegada y registrar inasistencia. Finalizar la atención es del médico (`puedeRegistrar`, en «Registrar atención»). Si el servidor rechaza un cambio, el panel muestra su motivo. No hay un selector libre de estados.
- Verificado contra el API clínico 5088 en el commit de backend 7904066 (BE-12 a BE-15): búsqueda y especialidad reales. Todas las capturas de `docs/capturas/fe-10-12/` son contra ese API.

## Notificaciones del médico (FE-15)

Campana en Mi agenda conectada a BE-18 (propuesta v1.4 de Codex; tipos en `src/app/api/esquema-v14.ts`, que reemplaza a `esquema-v13.ts` e incluye v1.3).

- **Contador:** `GET /api/notificaciones/resumen` al abrir Mi agenda, cada 60 s mientras la vista está abierta y después de cada lectura. El número siempre es el del servidor.
- **Listado:** `GET /api/notificaciones` con filtro «Todas» / «No leídas» (lo filtra el servidor) y paginación de 20. Cada aviso muestra motivo, paciente, fecha de atención, centro y box, especialidad, estado actual (y el estado al avisar si cambió) y la hora del aviso. Hay estados de carga, vacío y error con reintento.
- **Lectura:** `PATCH /api/notificaciones/{id}/leer`, con el encabezado CSRF del interceptor. La marca «Leída» sale de la respuesta real.
- **Ir a la cita:** «Ver cita» abre `/mi-agenda?fecha=<día de cita.inicio>&cita=<id>`, resalta la cita, le da el foco y marca el aviso como leído. El día se toma de `cita.inicio`, nunca de `creadaEn`.
- La seguridad es del servidor: secretaría y jefatura reciben 403 y un aviso ajeno da 404. Angular no filtra avisos. Los mocks de desarrollo solo responden listas vacías, no inventan avisos.
- Pruebas: 201 unitarias. `tests/e2e/notificaciones.spec.ts` corre contra el API real 5088 sin mocks: genera avisos con cambios de secretaría, revisa contador, listado, lectura, persistencia, filtro y navegación, además del aislamiento por médico y el 403 de secretaría. Capturas reales en `docs/capturas/fe-15/`; axe no encontró violaciones y no hay desborde a 375 px.

## Dos centros y autoría (BE-19, BE-20, propuesta v1.6)

Los tipos salen de `backend/openapi-v1.6.proposed.json` de Codex (SHA-256 AA960658…, la versión aprobada) en `src/app/api/esquema-v16.ts`, que reemplaza a `esquema-v14.ts`. `contracts/openapi.yaml` sigue en v1.2 hasta que se promueva v1.6. Entonces `npm run gen:api` regenera `esquema.ts` y `modelos.ts` vuelve a importar de `./esquema`.

- **BE-19, secretaria de dos centros:** Daniela (`secretaria.demo`) elige Providencia o Ñuñoa en el selector superior, en la misma sesión. Profesionales y boxes se filtran por el `centroId` del catálogo, porque los box B1 y B2 se repiten entre centros. Al cambiar de centro se cierra la cita abierta y se limpian los filtros. Las citas de demo de Ñuñoa (`origen.tipo = simulada`) se rotulan «Demo simulada», sin fecha ni autor. `secretaria2.demo` ve solo Providencia y el servidor le niega Ñuñoa (403).
- **BE-20, autoría:** el formato es el mismo en toda la app, «Nombre (Rol)», con la identidad que resuelve el servidor. Sin nombre se muestra el ID técnico, y sin nada, «No disponible». Nunca se usa el usuario actual. Se aplica en:
  - el origen de la cita;
  - el historial de ofertas (quién ofreció y quién registró la respuesta);
  - la nota de atención y la ficha («Registrada por»);
  - el cupo liberado («Cancelada por»);
  - los recordatorios.
- **Historial de estados:** el panel de la cita muestra `historialEstados` en el orden del servidor, con fecha, cambio y actor. Si la lista viene vacía dice «Sin cambios de estado registrados en MediSlot.». Un servidor sin el campo (legacy) no muestra la sección.
- **Pruebas:** 216 unitarias. `tests/e2e/multicentro-autoria.spec.ts` corre contra el API real 5088 sin mocks. La suite completa da 46 pasan y 1 omitida (legacy). axe no encontró violaciones y no hay desborde a 375 px. Capturas en `docs/capturas/be-19-20/`.
