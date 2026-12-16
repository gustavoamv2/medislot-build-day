# Decisiones D1–D9 — aprobadas para iniciar

- D1: Angular 19 standalone + CDK, sin Ionic.
- D2: Componentes propios y CSS, sin librería UI adicional.
- D3: SVG sencillo para gráficos, con información textual accesible.
- D4: Tipos OpenAPI generados por openapi-typescript y HttpClient; no cambiar contrato unilateralmente.
- D5: Interceptor de mocks solo dev, fixtures basados en datos. CI de integración no usa mocks.
- D6: Backend es autoridad del reloj. Referencia fija 16-12-2026 12:00; franja dinámica muestra el reloj simulado real. CA3 usa escenario aislado a las 09:30 del 17-12, cancelar CIT-0068 30 min antes. Reloj local solo para presentación, no reglas.
- D7: Jasmine/Karma + Playwright; axe opcional si no retrasa P0.
- D8: Oferta iniciada y respuesta separada; rechazo/no contesta genera automáticamente siguiente oferta pendiente, si hay candidato. Aceptación atómica descrita en contracts/README.md.
- D9: código N231 como clave, etiqueta oficial y alias cuando difieren.
- R09: agendar manualmente fuera de alcance; la única creación de cita es reemplazo por una oferta aceptada.
- Aprobadas rutas extra de catálogo, reloj, reportes, historial y demo. Recordatorios P1. Las rutas de demo solo existen en entorno de datos aislado; no habilitar reinicio compartido de auditoría.
- La tasa de recuperación sin liberaciones es null/Sin datos; las cantidades conocidas pueden ser 0. Las 5 canceladas importadas no crean cupos por carecer de fecha de cancelación.

Aprobación de propuesta técnica por el asistente de Gustavo conforme a solicitud; Gustavo mantiene control de decisiones y fusiones. Contrato v1 se redactó aquí, no ha sido emitido por Codex ni validado contra servidor.
