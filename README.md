# MediSlot v1.6 — No-show: cupos que no se pierden

Prototipo full-stack del Problema 1 de Build Day UC CHRISTUS. Gestiona la agenda ambulatoria, recupera cupos liberados mediante una lista de espera ordenada y permite medir la capacidad recuperada.

**Demo:** https://medislot-build-day.onrender.com
**Repositorio:** https://github.com/gustavoamv2/medislot-build-day
**Versión:** OpenAPI 1.6.0 · Datos exclusivamente ficticios; no apto para uso clínico real.

## Acceso a la demo

La contraseña común de demostración autorizada para las 13 cuentas es **`MediSlotDemo-BuildDay-2026!`**. Es exclusiva de este entorno ficticio y no es una credencial de infraestructura. No usar datos personales reales. Cualquier evaluador puede iniciar sesión y modificar la demo; para repetir los criterios sin afectar a otros, usar el laboratorio aislado.

| Usuario | Perfil | Centro / profesional |
|---|---|---|
| `secretaria.demo` | Daniela Montes Rojas | Providencia y Ñuñoa |
| `secretaria2.demo` | Camila Soto Vega | Providencia |
| `jefatura.demo` | Jefatura | Providencia, indicadores agregados |
| `medico.felipe.vidal` | Felipe Vidal Lagos | Providencia, PROF-01 |
| `medico.tomas.araya` | Tomás Araya Campos | Providencia, PROF-02 |
| `medico.javier.vega` | Javier Vega Muñoz | Providencia, PROF-03 |
| `medico.javier.vidal` | Javier Vidal Navarro | Providencia, PROF-04 |
| `medico.paula.fuentes` | Paula Fuentes Rojas | Providencia, PROF-05 |
| `medico.fernanda.munoz` | Fernanda Muñoz Leiva | Providencia, PROF-06 |
| `medico.diego.araya` | Diego Araya Vega | Providencia, PROF-07 |
| `medico.camila.vega` | Camila Vega Araya | Providencia, PROF-08 |
| `medico.tomas.soto` | Tomás Soto Araya | Ñuñoa, PROF-09 |
| `medico.isabel.campos` | Isabel Campos Vidal | Ñuñoa, PROF-10 |

## Solución y decisiones técnicas

- **Secretaría:** agenda por fecha, profesional, box y estado; búsqueda por PAC o nombre; llegada, cancelación, recordatorios y recuperación de cupos.
- **Recuperación:** recomendación explicable, registro de ofertas y respuesta, avance automático ante rechazo/no respuesta, y creación transaccional de una nueva cita cuando se acepta.
- **Jefatura:** cupos liberados/recuperados, tasa de recuperación, horas reasignadas, pérdidas y trazabilidad de ofertas.
- **Mejoras:** usuarios por médico, especialidad en la atención, autorización por centro, alertas persistidas y ficha ficticia. No existe integración con una ficha clínica real.
- **Arquitectura:** Angular 19 + TypeScript, API REST ASP.NET Core .NET 8 + EF Core, PostgreSQL 16. Docker compila frontend y backend y sirve ambos en el mismo origen HTTPS de Render. El [contrato OpenAPI 1.6](contracts/openapi.yaml) es la fuente común de integración.
- **Reglas en servidor:** máquina de estados R1, cancelación elegible desde 60 minutos (R2), orden prioridad clínica Alta/Media/Baja y antigüedad (R3), mismo centro/especialidad y exclusión de solapamientos (R4), ofertas trazables sin API de borrado (R5), restricciones PostgreSQL de intervalos para box y paciente (R6), riesgo por al menos dos inasistencias en ventana de 90 días (R7).
- **Concurrencia:** una oferta pendiente por cupo, restricciones de unicidad y exclusión, transacción para aceptación y control de versiones/idempotencia. La API no confía en el actor enviado por el cliente.
- **Seguridad:** sesiones por cookie Secure/HttpOnly/SameSite=Strict en alojamiento, CSRF, limitación de intentos, roles, aislamiento de centros y médicos, contraseñas con hash individual; PostgreSQL en red privada con TLS en modo alojado. La contraseña compartida se admite exclusivamente para esta demo.
- **Datos:** códigos de la Norma Técnica N°231 preservados, fecha de referencia simulada 16-12-2026 12:00 de Santiago. Las cinco citas canceladas de la fuente no aportan hora de cancelación: no se inventan cupos. Un duplicado del historial original se conserva por no poder determinar si es erróneo. Las 153 citas y las 40 entradas de espera originales se mantienen; la ampliación añade 12 citas y 2 entradas de espera de Ñuñoa identificadas como simuladas. Después de restaurar: 165 citas, 42 esperas, 396 filas de asistencia, 146 pacientes, 10 profesionales y 13 cuentas.

## Cómo ejecutar

### Demo publicada

Abrir la URL anterior e iniciar sesión con las cuentas de prueba. El reinicio y los escenarios de prueba están deshabilitados en el servicio público.

### Laboratorio local (PowerShell)

Requisitos: Docker Desktop/Compose, Node.js 22/npm y Chrome o Edge, espacio disponible y puertos libres.

```powershell
git clone https://github.com/gustavoamv2/medislot-build-day.git
cd medislot-build-day
git switch release/render
$env:MEDISLOT_DEMO_PASSWORD = 'MediSlotDemo-BuildDay-2026!'
.\backend\start-clinical-demo.ps1
cd frontend
npm ci
npm run gen:api
$env:MEDISLOT_API_URL = 'http://127.0.0.1:5088'
npm run start:api
```

Abrir http://localhost:4200. API local: http://127.0.0.1:5088. Para detener la API, desde la raíz ejecutar `docker compose -p medislot-clinical -f backend/compose.yml stop`. No borrar volúmenes para detener el servicio. La instancia local es de laboratorio; no exponerla a internet.

## Cómo probamos el flujo

Los criterios en [ejemplos_aceptacion.json](data/ejemplos_aceptacion.json) se validaron con PostgreSQL real y pruebas E2E de navegador contra el API real sin mocks de integración.

| Caso | Resultado esperado |
|---|---|
| CA1 | Cardiología: PAC-022, PAC-014, PAC-031. |
| CA2 | PAC-022 rechaza, sigue PAC-014; dos ofertas registradas. |
| CA3 | Cancelación 30 minutos antes: no se genera cupo. |
| CA4 | Atendida → no asistió: 409, estado preservado. |
| CA5 | PAC-052: marca de riesgo por 05-10 y 20-11. |

```powershell
# Desde la raíz; crea entornos Docker aislados.
.\backend\verify-be10-regression.ps1 -IncludeVisit -IncludeRateLimit
```

Evidencia acumulada: backend BE-01 a BE-21 aprobado, CA1–CA5 y concurrencia; 216 unitarias de frontend y 46 E2E aprobadas (1 legacy omitida); build integrado Docker y smoke local con PostgreSQL TLS; smoke HTTPS público aprobado antes de la restauración. El 21-12-2026 la restauración verificó las huellas de 26 tablas y conservó 13 identidades y permisos. El smoke final publicado `backend/verify-release-v16-public.ps1` pasó: 153 citas originales únicas con cero diferencias en los campos comprobados, 12 citas simuladas, 42 entradas de espera, 13 cuentas autenticadas, permisos y cierre de sesión. BE-03 reforzado pasó la restricción PostgreSQL de box ocupado con un paciente distinto y la concurrencia 200/409, sin duplicar citas. Los registros de prueba permanecieron fuera de Render.

Consulte la [matriz de aceptación](docs/entrega/MATRIZ_ACEPTACION.md) y la [guía de evaluación](docs/entrega/GUIA_EVALUACION.md) para pruebas reproducibles sin alterar Render. No se afirma una certificación clínica o prueba de penetración completa.

## Qué dejamos fuera

Envío real de llamadas o mensajes, ficha clínica real o integración con sistemas hospitalarios, tratamiento de datos reales, gestión de identidad institucional y alta disponibilidad productiva. La creación ordinaria de citas queda fuera: el alta operativa implementada corresponde a recuperación de cupos. El login y las fichas simuladas son mejoras de demostración, no requisitos obligatorios del desafío. Los relojes y datos de prueba se aíslan del servicio compartido.

## Uso y validación de IA

Gustavo Molina coordinó y revisó el trabajo. Se utilizó Claude Code para Angular, accesibilidad y E2E; Codex para arquitectura, .NET/PostgreSQL, migraciones, API, reglas, seguridad y pruebas automatizadas. Se dividieron cambios por ramas/worktrees, se aprobó un contrato OpenAPI antes de integrar y se revisaron conflictos, datos y resultados. Las salidas de IA fueron contrastadas con archivos originales, criterios oficiales, pruebas negativas, concurrencia real, persistencia, builds y comprobaciones de la demo. La publicación se autorizó y verificó por el responsable. Se preservó la procedencia de los datos, sin inventar autoría histórica. **La IA no decide la prioridad clínica:** la recomendación es determinista y auditable.

## Defensa: ¿qué pasaría con 5.000 personas en espera?

El orden no cambiaría. La implementación actual carga entradas de la especialidad y conflictos del intervalo y ordena en memoria por prioridad, fecha e ID como desempate. Para escalar, trasladaría los filtros y orden a PostgreSQL usando un índice compuesto centro/especialidad/activo/prioridad/antigüedad/ID, exclusión de citas solapadas con `NOT EXISTS` e índices adecuados; paginaría candidatos y congelaría únicamente la oferta activa. Mantendría la transacción, revalidación al aceptar e historial de ofertas. Mediría p50/p95/p99, consultas y concurrencia con 5.000 registros ficticios, comparando el ranking con CA1 y los mismos filtros. No se ha ejecutado un benchmark de 5.000 personas ni se promete una latencia no medida.

## Documentación

- [Matriz de aceptación](docs/entrega/MATRIZ_ACEPTACION.md)
- [Guía de evaluación](docs/entrega/GUIA_EVALUACION.md)
- [Manual y flujo de demo](docs/entrega/MANUAL_USUARIO.md)
- [Cierre técnico, arquitectura y defensa](docs/entrega/CIERRE_TECNICO.md)
- [Texto de envío del formulario Build Day](docs/entrega/FORMULARIO_BUILD_DAY.md)

La versión publicada y comprobada antes de la documentación de cierre corresponde al commit `33c8b0ac2f5f634cbb3c25cbd919d8be65a22819` (`release/render`), código validado `6a7afe6`. Las nuevas evidencias no cambian las reglas de negocio.
