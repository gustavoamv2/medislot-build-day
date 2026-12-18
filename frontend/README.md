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

### Lista de espera (propuesta, fuera del contrato)

`GET /api/lista-espera?centroId=` no existe en el contrato v1.0.1 ni en el handoff v1.1. El frontend lo propone con el tipo `ListaEspera` de `api/modelos.ts` y solo el mock lo responde, con `data/lista_espera.csv` en el orden de la fuente. Contra el API real la sección recibe 404 y lo informa sin mostrar datos de reemplazo. La pantalla nunca reordena: la prioridad la calcula el servidor.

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
