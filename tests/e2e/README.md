# Pruebas E2E de MediSlot

Recorren la aplicación en Chrome contra el **API real**, sin mocks: CA1 a CA5, Dermatología, aceptación de una oferta, recordatorios, conflictos 409, pérdida de conexión, idempotencia y accesibilidad (axe, teclado, 375 y 768 px).

```powershell
npm ci
$env:MEDISLOT_API_URL="http://127.0.0.1:5083"
npm test
```

Requiere el API en modo demo, Google Chrome y las dependencias de `frontend/` instaladas (`npm ci`). La suite levanta el frontend en el puerto 4310 y lo cierra al terminar.

**Cada prueba reinicia los datos de la demo** y al final quedan en su estado original. No la ejecutes mientras otra persona usa ese API. Para no interferir, apunta `MEDISLOT_API_URL` a otra instancia.

| Archivo | Cubre |
|---|---|
| `criterios.spec.ts` | Criterios de aceptación y flujo completo |
| `errores.spec.ts` | Conflictos, red y ProblemDetails |
| `accesibilidad.spec.ts` | WCAG A/AA automatizable, teclado y anchos angostos |

`E2E_CANAL` cambia el navegador (por ejemplo `msedge`). Las pruebas van de a una porque comparten datos y reloj, y no tienen reintentos para no ocultar fallos.

axe detecta solo una parte de los problemas de accesibilidad; no reemplaza una revisión con lector de pantalla.
