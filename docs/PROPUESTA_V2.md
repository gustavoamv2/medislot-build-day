# MediSlot — Propuesta técnica v2
## Desafío Full-Stack UC CHRISTUS · Problema 1 (No-show)

**Responsable:** Gustavo Molina | **Fecha:** 16 de diciembre de 2026

## 1. Resumen ejecutivo

MediSlot es un prototipo original de gestión activa de capacidad ambulatoria. Permite que una secretaria administre la agenda, recupere cupos elegibles mediante una lista de espera explicable y registre cada oferta; la jefatura puede medir la recuperación de capacidad y las causas de pérdida. Datos exclusivamente ficticios.

La propuesta se diferencia por resolver cuatro problemas simultáneos: flujo operativo, integridad de las reservas, trazabilidad y medición de resultados. La IA se empleará en el proceso de desarrollo y validación, no para modificar las prioridades clínicas.

**Objetivo de entrega:** aplicación navegable, API documentada, datos reproducibles, pruebas verificables, README y URL de demostración si el despliegue es viable. No afirmar que el producto está listo para uso clínico real.

## 2. Decisiones respecto de la propuesta original

| Aspecto | Decisión v2 | Motivación |
|---|---|---|
| Frontend | Angular 19 + TypeScript, Ionic selectivo | Alineación con la tecnología observada en la propuesta original; interfaz propia, pensada para escritorio de admisión. |
| Backend | ASP.NET Core + EF Core | Propuesta de compatibilidad razonable, sin afirmar conocer el backend privado de UC CHRISTUS. Confirmar dominio suficiente el primer día; NestJS + Prisma es alternativa si acelera claramente la entrega. No mantener dos implementaciones. |
| Persistencia | PostgreSQL desde el inicio | Validar concurrencia e intervalos sobre el mismo motor en desarrollo, pruebas y despliegue. |
| Diseño | Marca propia MediSlot, accesibilidad y español claro | No copiar una interfaz propietaria ni incorporar logotipo institucional sin autorización. |
| Arquitectura | Monolito modular | Menos infraestructura y más tiempo para calidad verificable. |
| Entrega | Docker Compose, Swagger/OpenAPI, CI y despliegue sencillo | Instalación reproducible y evidencia para evaluación. |
| Marco de trabajo | Codex y Claude Code en worktrees y ramas separadas | Paralelismo seguro, contratos compartidos y revisión cruzada. |

Las versiones concretas y disponibilidades de despliegue se validarán al inicializar el entorno. La investigación tecnológica de la propuesta original es una referencia, no una verificación independiente del stack interno de UC CHRISTUS.

## 3. Producto y experiencia de usuario

### Pantalla A: centro de operaciones de la secretaria

- Selector de secretaria y centro; no implica autenticación real.
- Agenda por día, profesional y box; filtro por especialidad y estado.
- Estados claros con texto, no solo color.
- Acciones válidas según R1: confirmar, registrar llegada, atención, cancelación o no asistencia.
- Panel contextual lateral: cita seleccionada, acción disponible, riesgo y razón, cupo asociado.
- Bandeja de cupos recuperables: orden operativo por proximidad de inicio, sin alterar el ranking de pacientes.
- Feedback en español ante errores, sin ocultar ni perder el estado de la operación.

### Pantalla B: recuperación de cupos

1. Seleccionar un cupo liberado elegible.
2. Mostrar candidato recomendado, código de paciente y motivo: especialidad, centro, prioridad, antigüedad y ausencia de conflicto horario.
3. Iniciar oferta y registrar la interacción.
4. Aceptar, rechazar o marcar no contestó; el sistema avanza al siguiente candidato cuando corresponda.
5. Al aceptar, crear la cita de reemplazo y cerrar cupo en una única transacción.

La selección es determinista: prioridad Alta > Media > Baja; fecha de ingreso ascendente; ID como desempate técnico estable solo cuando fecha y prioridad coinciden. El riesgo de inasistencia no cambia la prioridad clínica. Mostrar motivos de exclusión sin revelar datos innecesarios.

### Pantalla C: panel jefatura

| Indicador | Definición |
|---|---|
| Cupos liberados | Cupos creados por cancelaciones elegibles en el período. |
| Cupos recuperados | Cupos con aceptación y cita de reemplazo confirmada por la aplicación. |
| Tasa de recuperación | Recuperados / liberados; mostrar sin datos si denominador cero. |
| Horas recuperadas | Suma de duración de cupos recuperados / 60; representa capacidad reasignada, no atención efectivamente realizada. |
| Tiempo de recuperación | Promedio desde liberación hasta aceptación para cupos recuperados. |
| Ofertas por recuperación | Ofertas asociadas a cupos recuperados / cupos recuperados. |
| Pérdida de capacidad | Separar cancelaciones tardías, inasistencias y cupos liberados que vencieron sin recuperación; evitar doble conteo. |

Filtros por centro, especialidad y período. Indicadores reconciliables con la auditoría, sin inventar datos ni porcentajes.

### Pantalla D: recordatorios preventivos

Lista de citas próximas de pacientes con dos o más inasistencias en la ventana de 90 días, con conteo y acción de registrar recordatorio. No enviar mensajes reales ni penalizar a pacientes por su riesgo. El registro del recordatorio es un extra y se elimina del alcance si amenaza los criterios obligatorios.

### Modo demostración

Fecha/hora simulada visible, fixtures ficticios reproducibles para CA1–CA5, reinicio controlado de los datos de demo (solo conjunto aislado; nunca borrar auditoría de una instancia compartida). Escenario guiado de concurrencia, con evidencia de una sola reserva. No confundir reloj de simulación con hora real ni permitir que el reloj del cliente gobierne las reglas del servidor.

## 4. Arquitectura y modelo de dominio

```text
Angular SPA (agenda, ofertas, informes)
                  │ HTTP / JSON
          API ASP.NET Core + OpenAPI
                  │
        Servicios de aplicación / casos de uso
         ├─ Agenda y máquina de estados
         ├─ Cupos y política de liberación
         ├─ Lista de espera y elegibilidad
         ├─ Ofertas, eventos y aceptación atómica
         ├─ Riesgo de inasistencia
         └─ Informes
                  │
             EF Core / PostgreSQL
```

El dominio no depende del frontend. Validaciones en servidor; la UI solo refleja las acciones legales. Usar reloj inyectable con zona America/Santiago y fecha de referencia del 16-12-2026; las comparaciones se realizan con instantes coherentes y pruebas deterministas. Validar formato de fechas de los archivos originales antes de sembrar.

| Entidad | Responsabilidad |
|---|---|
| Centro, Profesional, Box | Catálogos y relaciones verificadas en los datos. Box con ámbito de centro. |
| Paciente | Código ficticio y tipo de identificador; no generar nombres si los archivos no los suministran. |
| Cita | Paciente, profesional, box, centro, especialidad, intervalo y estado. |
| EventoCita | Transición, fecha, secretaria, ID de correlación. |
| Cupo | Cita origen única, intervalo, especialidad, centro, box, profesional, estado y datos de recuperación. |
| ListaEspera | Paciente, especialidad, centro, prioridad, fecha de ingreso y estado. |
| Oferta | Identidad y datos fijos de una oferta; máximo una oferta pendiente por cupo. |
| EventoOferta | Creación y resultado de la oferta con fecha y actor; historial de solo inserción a nivel de aplicación y sin rutas de borrado. |
| HistorialAsistencia | Datos de asistencia que sustentan R7. |

No asegurar que la auditoría es criptográficamente inmutable: el alcance es un registro de solo inserción protegido por la aplicación, restricciones y permisos apropiados. No exponer rutas de edición/borrado de eventos. La selección de secretaria no acredita identidad.

### Reglas críticas y consistencia

- R1: implementar exactamente agendada → confirmada → llegó → atendida; permitir salida a cancelada/no_asistio desde agendada o confirmada únicamente. Rechazar transiciones inválidas en servidor.
- R2: cancelada con al menos 60 minutos de antelación genera un único cupo; 59 minutos no; no_asistio nunca genera cupo. No confundir cancelación con ausencia.
- R3/R4: ranking determinista y filtro de especialidad, centro y conflicto horario. No cambiar prioridad por riesgo. Si el archivo de agenda no tiene centro_id, resolver con un mapeo respaldado por los datos o registrar el supuesto y solicitar aclaración; no adivinar.
- R5: rechazo/sin respuesta cierra la oferta actual y habilita la siguiente. CA2 exige conservar dos ofertas: iniciar la segunda como pendiente si el flujo de avance automático y la evidencia del paquete lo confirman; si se agotan los candidatos, conservar el cupo sin candidatos hasta expirar. Registrar explícitamente esta semántica.
- R6: impedir solapamientos por centro y box mediante intervalos semiabiertos [inicio, fin), no solo igualdad de hora. En PostgreSQL, considerar restricción de exclusión por rango para citas que ocupan box, con migración reproducible; alternativa: bloquear un recurso estable y comprobar intervalos dentro de transacción. Documentar modelo elegido y probar concurrencia real. Una cancelación no bloquea su cupo. Las citas atendidas conservan su intervalo histórico.
- R7: evaluar dos o más no_asistio dentro de los 90 días hasta la fecha de referencia, sin contar eventos futuros; definir y probar inclusividad de límites según datos.

### Aceptación transaccional

En una misma transacción: bloquear/revalidar el cupo y la oferta pendiente, comprobar antigüedad y elegibilidad vigentes, validar que no exista conflicto de box/paciente, crear cita de reemplazo, registrar respuesta y evento, cambiar estado del cupo y resolver la entrada correspondiente de espera según el modelo. Un ID de operación único permite reconocer reintentos de la misma solicitud; una solicitud independiente que llega tarde recibe 409. Un fallo revierte todos los cambios. Las pruebas deben ejecutar dos aceptaciones concurrentes contra PostgreSQL con conexiones independientes.

### Contrato HTTP mínimo (congelar antes del paralelo)

| Método | Ruta | Finalidad |
|---|---|---|
| GET | /api/secretarias | Selector ficticio |
| GET | /api/agenda?fecha=&centroId= | Agenda y acciones permitidas |
| POST | /api/citas/{id}/transiciones | Ejecutar estado solicitado con actor e ID de operación |
| GET | /api/cupos?fecha=&centroId= | Bandeja operativa |
| GET | /api/cupos/{id}/candidatos | Ranking y justificación |
| POST | /api/cupos/{id}/ofertas | Iniciar oferta válida |
| POST | /api/ofertas/{id}/respuesta | Aceptar, rechazar o no contesta |
| GET | /api/cupos/{id}/ofertas | Historial |
| GET | /api/reportes/cupos | KPIs |
| GET | /api/recordatorios?fecha=&centroId= | Recordatorios priorizados |
| GET | /health | Salud técnica básica |

OpenAPI contiene ejemplos, DTOs, enums y códigos de error. 400 entradas inválidas, 404 inexistentes y 409 conflictos de estado/reserva; respuestas con código estable, mensaje en español y correlación. Acordar variantes antes de programar ambos lados. No usar IDs, credenciales o información real del postulante.

## 5. Estrategia de pruebas y criterios de aceptación

| Caso | Evidencia obligatoria |
|---|---|
| CA1 | PAC-022 antecede PAC-014 y PAC-031. |
| CA2 | Rechazo PAC-022, siguiente oferta PAC-014, registro permanente de ambas. |
| CA3 | Cancelación a 30 min no libera cupo. |
| CA4 | Atendida → no_asistio rechazada sin cambiar datos. |
| CA5 | PAC-052 marcado en referencia 16-12 por fechas 05-10 y 20-11. |
| R2 límite | 59 min no; 60 min sí; ausencia no libera. |
| R3/R4 | Desempate estable, centro distinto y conflicto de horario excluidos. |
| R6 | 10:00–10:30 y 10:15–10:45 en mismo box no coexisten; citas adyacentes sí. |
| Concurrencia | Dos solicitudes diferentes sobre un cupo producen una única recuperación. |
| Idempotencia | Reintento con mismo ID no duplica evento ni cita. |
| Fallo parcial | Error durante aceptación revierte toda la transacción. |
| Seed | Importación repetida no duplica datos; errores de columnas/mapeos informados. |
| UI | Flujo E2E real desde cancelación hasta recuperación y actualización del KPI. |

xUnit para dominio e integración (si backend .NET), pruebas frontend y Playwright E2E. CI ejecuta compilación, lint y pruebas; pruebas de concurrencia contra la base real de prueba. Registrar resultados honestos y reproducibles en README, no declarar pruebas pasadas sin ejecutarlas.

## 6. Orquestación simultánea: Codex + Claude Code

### Modelo operativo

Gustavo es Product Owner, arquitecto responsable y único aprobador de cambios de alcance y fusiones a main. Codex y Claude Code son dos carriles de desarrollo, no dos agentes escribiendo indiscriminadamente en las mismas carpetas.

```text
              GUSTAVO / decisiones y revisión
                         │
       Contratos + requisitos + tareas compartidos (Git)
                ┌────────┴────────┐
                │                 │
          CODEX / backend   CLAUDE CODE / frontend
          dominio, API,     UX, pantallas, mocks,
          BD, pruebas       pruebas de interacción
                │                 │
                └────────┬────────┘
                         │
            Revisión cruzada + PR + CI
                         │
               Integración y demo real
```

Los roles se pueden invertir si el dominio demostrado de cada herramienta lo aconseja; se asignan por aislamiento del código, no por supuesta superioridad de un modelo. No se necesita una plataforma de orquestación adicional para este plazo. El flujo se coordina mediante Git, contratos y un tablero de tareas versionado.

### Layout del repositorio y propiedad

```text
medislot/
  backend/                       CODEX escritor
  frontend/                      CLAUDE CODE escritor
  tests/e2e/                     CLAUDE CODE escritor después de congelar API
  contracts/openapi.yaml         responsable integrador; cambios aprobados
  data/                          originales de solo lectura
  docs/                          responsable integrador
    decisions/
    acceptance-criteria.md
    ai-usage.md
    demo-guide.md
  orchestration/
    TASKS.md
    HANDOFF_TEMPLATE.md
  .github/workflows/             integrador
  docker-compose.yml             integrador
  README.md                      integrador
  AGENTS.md                      reglas compartidas
  CLAUDE.md                      remite al contrato y reglas compartidas
```

Los agentes pueden leer todo el repositorio, pero solo editar sus rutas asignadas. Cualquier cambio transversal se propone al integrador en un handoff. No editar migraciones, dependencias globales, contratos o configuración de otro carril sin acuerdo explícito.

### Preparación una sola vez

En un repositorio Git nuevo que Gustavo haya aprobado, crear el esqueleto, guardar requisitos y contratos, y confirmar el primer commit en main. Después, desde el directorio raíz del repositorio:

```powershell
git status
git worktree add -b feat/codex-backend ../medislot-codex main
git worktree add -b feat/claude-frontend ../medislot-claude main
git worktree list
```

Las dos ramas y carpetas son ejemplos; comprobar que no existan previamente. Abrir una sesión de Codex en medislot-codex y una sesión de Claude Code en medislot-claude. Usar permisos acotados; no conceder acceso a cuentas clínicas, secretos ni despliegues de producción. El código compartido se sincroniza por commits/PR, no copiando carpetas ni haciendo modificaciones concurrentes del mismo archivo.

Durante el paralelo, el frontend trabaja contra mocks basados en contratos OpenAPI y fixtures. El backend trabaja contra PostgreSQL local de prueba. Para integrar, únicamente una instancia coordinada usa la base y los puertos de integración. Si cada carril necesita infraestructura, usar nombres de proyecto Compose, puertos y bases separados. No ejecutar dos migraciones incompatibles sobre una misma base.

### Protocolo de trabajo por tarea

1. Integrador crea tarea con ID, archivos autorizados, dependencia, alcance, criterios y prueba esperada.
2. Agente lee requisitos y contrato; declara tareas bloqueadas y supuestos.
3. Agente implementa únicamente su tarea, ejecuta pruebas pertinentes y genera commit/PR no mezclado con otros cambios.
4. El otro agente revisa el diff y reporta hallazgos sin editar la rama ajena. Si se asigna una corrección de otra capa, se abre una rama específica y se cambia la propiedad temporalmente.
5. Autor corrige hallazgos, CI valida, Gustavo aprueba y fusiona.
6. Integrador actualiza rama base y contratos de forma coordinada, prueba el flujo real y crea siguiente tareas. Si hay conflicto, suspender la tarea afectada; no forzar push ni reescribir trabajo ajeno.

Formato de handoff:

```yaml
task: BE-03
owner: codex
status: review_required
branch: feat/codex-backend
base_commit: <sha>
scope: [backend/]
changes: [resumen verificable]
acceptance: [R5, R6]
tests_run:
  - command: <comando realmente ejecutado>
    result: <pass|fail|not_run y motivo>
contracts_changed: false
risks: []
blockers: []
next_action: review
```

### Prompt inicial para Codex

> Actúa como Backend Lead de MediSlot. Lee AGENTS.md, las reglas R1–R7, CA1–CA5 y contracts/openapi.yaml. Trabaja solo en backend/ en tu worktree. Implementa dominio aislado, API .NET/EF Core/PostgreSQL, importación validada, máquina de estados, ranking explicable, aceptación transaccional, restricciones horarias, auditoría y pruebas. No cambies contratos ni rutas ajenas sin propuesta aprobada. Prioriza criterios obligatorios y entrega una sub-tarea a la vez. Antes de codificar, identifica dependencias y ambigüedades de los datos. Ejecuta y reporta pruebas reales, diffs, decisiones, IDs de tareas, bloqueos y riesgos. No modifiques la rama main ni despliegues cuentas externas. Cualquier dato médico es ficticio; no uses LLM para priorizar pacientes.

### Prompt inicial para Claude Code

> Actúa como Frontend Lead y diseñador de interacción de MediSlot. Lee AGENTS.md, los criterios de aceptación y contracts/openapi.yaml. Trabaja solo en frontend/ y las pruebas E2E expresamente asignadas. Implementa una interfaz original Angular/TypeScript para admisión, con agenda, acciones válidas, bandeja de recuperación, panel explicable de candidatos, historial, dashboard y escenarios demo. Usa mocks que respeten los contratos mientras el API se desarrolla. No hardcodees resultados de negocio: el API es la fuente de verdad; los escenarios demo deben señalar sus fixtures. No copies interfaces ni marca propietaria. Prioriza teclado, foco, estados de carga/error/vacío y claridad en español. No modifiques el backend, el contrato ni main. Entrega por tarea con comando y resultados de pruebas, cambios y bloqueos.

### Prompt de revisión cruzada (para ambos)

> Revisa los cambios de la otra rama frente al contrato, requisitos y criterios de aceptación; no escribas en ella. Busca defectos reproducibles, especialmente incumplimientos, carreras, inconsistencias de estados, mala gestión de errores, accesibilidad y pruebas insuficientes. Clasifica bloqueante/alto/medio/bajo, indica archivo y línea, caso que falla, corrección mínima y prueba propuesta. Distingue hechos de hipótesis. No exijas ampliaciones de alcance. Usa datos ficticios. Reporta si no pudiste ejecutar pruebas.

### Qué no automatizar al principio

No crear un nuevo sistema de agentes, MCP personalizado ni administrador de múltiples LLM para este desafío. No dejar que agentes fusionen cambios, elijan tecnologías nuevas o publiquen sin revisión. Si más adelante se usa MCP o un script coordinador, debe limitarse a tareas y cambios auditables; no es parte del producto ni un requisito para demostrar paralelismo.

## 7. Cronograma y backlog (seis días, con colchón sujeto a fecha oficial)

| Día | Gustavo / integración | Codex | Claude Code | Puerta de calidad |
|---|---|---|---|---|
| D1, 16 dic | Validar archivos y fecha límite, stack, repo, contrato, base del CI | BE-01 perfilado de datos, modelo y estado; propuesta de contrato | FE-01 flujo UX y estructura SPA; mocks del contrato | Datos entendidos, contrato v1 y criterios aprobados; build inicial. |
| D2, 17 dic | Revisar entregas y resolver ambigüedades | BE-02 R1–R4, R7, seed; pruebas CA1/3/4/5 | FE-02 agenda, filtros, acciones, estados usando mocks | Dominio probado; agenda navegable. |
| D3, 18 dic | Integrar primer corte vertical | BE-03 R5/R6: ofertas, bloqueo, idempotencia, auditoría | FE-03 bandeja y flujo de recuperación, historial | Cancelar → ofertar → aceptar/rechazar sobre API real. |
| D4, 19 dic | Revisar métricas y flujo de secretaria | BE-04 reportes, riesgo/recordatorios, pruebas de integración | FE-04 dashboard, recordatorios, demo y feedback | CA1–CA5 end-to-end y métricas reconciliables. |
| D5, 20 dic | Revisión cruzada y freeze de features | BE-05 concurrencia, rollback, seed/error, seguridad básica | FE-05 E2E, accesibilidad, UI, errores | CI verde, cero bloqueantes, demo reproducible. |
| D6, 21 dic | Ensayo, README, decisiones, URL si viable; revisar evidencia IA | BE-06 Docker/API/ajustes asignados, sin sobrearquitectura | FE-06 ajustes de integración y capturas/demo | Entrega congelada, instalación limpia y defensa ensayada. |

La propuesta original menciona el 22 de diciembre a las 23:59 como colchón. Confirmarlo con el formulario oficial antes de depender de ese plazo; el objetivo es llegar con entrega utilizable el día 21. El estimado original de 4–6 horas debe verificarse: este plan distingue funcionalidades imprescindibles de extras y no supone una dedicación ilimitada.

### Backlog y recortes

| ID | Prioridad | Entrega |
|---|---|---|
| BE-01, FE-01 | P0 | Datos, modelo, contrato, shell navegable. |
| BE-02, BE-03, FE-02, FE-03 | P0 | Todas las reglas, flujo de ofertas y conflictos. |
| BE-04, FE-04 | P1 | Panel gerencial, recordatorios básicos y demo. |
| BE-05, FE-05 | P0 | Pruebas CA, integridad real, E2E y revisión cruzada. |
| BE-06, FE-06 | P0 | Ejecución reproducible, README y revisión final; despliegue P1. |
| P2 | Opcional | Filtros extra, tendencias, telemetría de rendimiento, mejoras visuales no esenciales. |

Si D3 termina sin flujo vertical integrado, congelar extras y reasignar ambos agentes a los bloqueantes de forma secuenciada. Si no hay despliegue persistente seguro, presentar ejecución local Docker y video/demo; no sacrificar consistencia ni ocultar la limitación.

## 8. Definición de terminado

- Reglas R1–R7 y CA1–CA5 implementadas y verificadas.
- CSV importados con mapeos, diccionario y fecha de referencia documentados; códigos N°231 preservados del paquete.
- Una sola fuente de verdad de estados y ranking: backend.
- Operaciones concurrentes no duplican reservas; historial visible.
- KPI y casos de demostración reproducibles.
- CI verde con comandos documentados, integración y E2E reales.
- Nueva instalación limpia sin secretos, configuración explícita y datos exclusivamente ficticios.
- README con decisiones, qué quedó fuera y uso/validación de IA; tabla de resultados real.
- En caso de URL pública, almacenamiento persistente, acceso y reinicio de demo controlados. Prototipo no operativo para pacientes reales.
- Revisión humana final y capacidad de explicar cada decisión sin depender de los agentes.

## 9. Defensa de cinco minutos

1. Problema y solución: una oportunidad de atención recuperable no debe perderse por gestión manual.
2. Secretario/a cancela cita elegible, se muestra ranking y justificación.
3. PAC-022 rechaza; PAC-014 aparece siguiente; acepta; se genera cita y queda historial.
4. Dashboard refleja recuperación y minutos recuperados (no atención efectivamente realizada).
5. Prueba de concurrencia e intento de transición ilegal, más CA3 y CA5 si da tiempo.
6. Diagrama, decisiones de consistencia y evidencia de revisión cruzada de IA.

Preparar respuesta sobre solapamientos, 60 minutos exactos, cómo se reintenta sin duplicar, por qué no usamos IA en el ranking, cómo se validaron datos y qué cambiaría para producción (autenticación y autorización reales, evaluación de privacidad y normativa, auditoría robusta, monitoreo y operación). No afirmar integración con UC CHRISTUS.

## 10. Próximos pasos antes de iniciar código

1. Obtener el paquete original P1, revisar LEEME, CSV, ejemplos y códigos, y confirmar mapeos de centros/boxes.
2. Confirmar fecha/hora de entrega, rúbrica, posibilidad de repositorio/URL y restricciones sobre uso de IA.
3. Confirmar stack según experiencia y entorno disponible; verificar herramientas y credenciales de despliegue sin compartir secretos.
4. Crear repo y contrato inicial; asignar tareas a ambos carriles por ID y arrancar las dos sesiones.
5. Mantener revisión humana de cada commit y demostrar el resultado, no solo la cantidad de código.

**Estado:** propuesta de ejecución; no se ha iniciado el repositorio ni se han ejecutado Codex o Claude Code sobre el proyecto. Las pruebas, despliegue y resultados están pendientes.
