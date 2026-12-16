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

Solo `environment.development.ts` importa el interceptor, así que las compilaciones de integración y producción no lo contienen. La interfaz muestra «Datos de prueba: sin servidor» cuando está activo.

Simula la lectura de secretarías, catálogos, reloj, agenda, cupos y reporte, y los cambios de estado de una cita. Los cambios viven en memoria: recargar la página vuelve a los datos originales. Cualquier otra ruta responde 501 `MOCK_NO_IMPLEMENTADO`: candidatos, registro de ofertas, recordatorios y escenarios demo necesitan `npm run start:api`.

El riesgo, las acciones permitidas y la regla de 60 minutos están imitados solo para usar la pantalla; no sirven como evidencia de que el backend cumple las reglas.

`esquema.ts` y `fixtures.json` son archivos generados: no se editan a mano.
