# MediSlot — Diagnóstico de datos y handoff D1
Fecha de análisis: 16-12-2026. Fuente: los siete archivos principales del desafío P1 y los cinco catálogos N°231 entregados por Gustavo. Todos los datos son ficticios. Esta revisión no constituye implementación ni pruebas de aceptación ejecutadas sobre una aplicación.

## Inventario verificado

| Archivo | Registros de datos (sin encabezado) |
|---|---:|
| agenda.csv | 153 |
| lista_espera.csv | 40 |
| centros.csv | 2 |
| historial_asistencia.csv | 396 |
| ejemplos_aceptacion.json | 5 casos obligatorios y 2 escenarios adicionales |
| LEEME.txt | Diccionario y fecha de referencia |
| CODIGOS_N231.md | Mapeo de catálogos |
| comuna_v1.0.0.csv | 346 |
| consulta_clinica_v1.0.0.csv | 2 |
| especialidad-subespecialidad_medica_v1.0.0.csv | 76 |
| region_v1.0.0.csv | 16 |
| tipo_identificador_v1.0.0.csv | 7 |

Los catálogos se entregan con separador punto y coma, Código;Valor. Las tablas operativas se entregan con coma. Mantener originales intactos. Importar con UTF-8 y tolerancia a BOM sin alterar códigos.

## Perfil de agenda

153 citas de 30 minutos (76,5 horas programadas), 51 por día (16, 17 y 18 de diciembre), 8 profesionales y 8 boxes. 93 pacientes distintos en la agenda; 40 en espera; 132 en historial y 132 distintos en la unión de los tres archivos.

| Estado original | Total |
|---|---:|
| agendada | 38 |
| confirmada | 62 |
| llego | 0 |
| atendida | 39 |
| cancelada | 5 |
| no_asistio | 9 |
| Total | 153 |

En el 16-12 hay 39 atendidas, 9 no_asistio y 3 pendientes (1 agendada, 2 confirmadas). Entre las 48 citas con resultado atendida/no_asistio ese día, la tasa observada de inasistencia es 18,75 %. No utilizar 153 como denominador para esa tasa, pues hay citas futuras.

| Especialidad (etiqueta fuente) | Código | Agenda | Lista de espera |
|---|---:|---:|---:|
| Cardiología | 3 | 45 | 10 |
| Traumatología | 53 | 36 | 8 |
| Dermatología | 12 | 18 | 5 |
| Gastroenterología | 18 | 18 | 7 |
| Medicina interna | 30 | 18 | 3 |
| Salud mental | 48 | 18 | 7 |

## Relaciones confirmadas

LEEME.txt establece explícitamente que todas las citas de agenda.csv pertenecen a CEN-01. No añadir ni inferir citas para CEN-02. Centros:

- CEN-01: Centro Médico Aurora Providencia (ficticio), DEIS inventado 999001, región 13, comuna 13123.
- CEN-02: Centro Médico Aurora Ñuñoa (ficticio), DEIS inventado 999002, región 13, comuna 13120.

| Profesional | Box | Código especialidad |
|---|---|---:|
| PROF-01 | B1 | 3 |
| PROF-02 | B2 | 3 |
| PROF-03 | B3 | 53 |
| PROF-04 | B4 | 53 |
| PROF-05 | B5 | 12 |
| PROF-06 | B6 | 18 |
| PROF-07 | B7 | 30 |
| PROF-08 | B8 | 48 |

La espera contiene 38 entradas de CEN-01 y 2 de CEN-02. Prioridades: 10 alta, 18 media, 12 baja. CEN-02: PAC-070 (Cardiología, Alta) y PAC-018 (Medicina interna, Media). No son elegibles para cupos de CEN-01.

## Catálogos N°231

Los cinco catálogos fueron leídos completos. Todos los códigos usados por las tablas operativas existen en los catálogos suministrados.

| Código especialidad | Valor catálogo | Etiqueta fuente si difiere |
|---|---|---|
| 3 | Cardiología | igual |
| 12 | Dermatología | igual |
| 18 | Gastroenterología Adulto | Gastroenterología |
| 30 | Medicina Interna | Medicina interna |
| 48 | Psiquiatría Adulto | Salud mental |
| 53 | Traumatología y Ortopedia | Traumatología |

Usar el código como clave relacional, no comparar textos de especialidad. Mostrar valor oficial del catálogo y, si beneficia al usuario, conservar etiqueta de origen como alias. No alterar los archivos originales. Tipo de consulta 1 primera consulta y 2 consulta de seguimiento; tipo de identificador 7 Número de Historia Clínica; región 13 Metropolitana de Santiago; comunas 13123 Providencia y 13120 Ñuñoa. DEIS del centro es inventado y no debe validarse contra establecimientos reales.

## Hallazgos de calidad

- No se detectaron celdas vacías en los cuatro CSV operativos, IDs de cita duplicados ni claves repetidas paciente/especialidad/centro en espera.
- No se detectaron solapamientos de intervalos entre citas por box, profesional o paciente en la agenda base.
- Historial: 308 asistio, 51 no_asistio, 37 cancelada; rango 2026-06-16 a 2026-12-15.
- Existe una fila idéntica repetida PAC-206, 2026-11-02, asistio (dos filas). El historial no tiene cita_id: podrían representar dos asistencias legítimas. Conservar ambas filas, identificarlas por origen/fila o surrogate ID y reportar el caso; no deduplicar por fecha automáticamente.
- Fecha de referencia exacta: 2026-12-16 12:00, hora local de Santiago. La ventana del riesgo se calcula mediante fecha de referencia menos 90 días; historial tiene precisión de día. En el paquete se identifican 10 pacientes con al menos dos no_asistio dentro de la ventana inclusiva; nueve aparecen en agenda: PAC-184, PAC-181, PAC-212, PAC-240, PAC-052, PAC-209, PAC-105, PAC-142, PAC-164.
- La agenda tiene cinco citas ya canceladas, pero no contiene la hora en que se cancelaron. No afirmar que cumplieron R2 ni incluirlas automáticamente como cupos liberados o recuperados. Mantener estado de origen y registrar recuperación únicamente a partir de una cancelación elegible con evento fechado. Si se desea simular cancelaciones anteriores, utilizar fixtures separados y explícitamente identificados.
- No se incluyen nombres personales, teléfonos, nombres de profesionales ni de secretarias. Usar códigos y secretarias demo explícitamente ficticias, sin modificar los archivos fuente. No se incluyen historiales de ofertas; inicializar el registro para nuevas operaciones.
- Los códigos de estado se conservan tal cual (llego, no_asistio); las etiquetas de UI pueden mostrarse con tildes.

## Escenarios respaldados por datos (comprobación analítica)

| Caso | Datos de origen | Resultado esperado |
|---|---|---|
| CA1 | CIT-0068 (17 dic 10:00, Cardiología, PROF-01/B1, confirmada, CEN-01); cancelación a las 09:00 o antes | PAC-022 primero, PAC-014 segundo, PAC-031 tercero. PAC-070 excluido por centro. |
| CA2 | Primera oferta PAC-022 rechazada | Crear segunda oferta pendiente PAC-014 y conservar las dos ofertas. |
| CA3 | Inicio 17 dic 10:00, cancelar 09:30 | No liberar cupo. |
| CA4 | Cita atendida → no_asistio | Rechazar sin modificar estado. |
| CA5 | PAC-052, CIT-0049 (16 dic 14:00); ausencias 05-10 y 20-11 | Marcar riesgo de inasistencia. |
| Adicional | CIT-0088 (17 dic 11:00, Dermatología); PAC-060 tiene CIT-0086 (Traumatología, misma hora) | PAC-060 excluido por conflicto; PAC-061 primero. |

La revisión estática de datos confirma los órdenes de CA1 y del ejemplo adicional Dermatología, no que la aplicación aún inexistente los cumpla.

## Ajustes obligatorios a propuesta v2

1. Centro_id CEN-01 de toda la agenda conforme al LEEME.
2. Fecha/hora simulada exacta 16-12-2026 12:00; permitir avanzar controladamente en demo para pruebas.
3. Persistir códigos N°231 y usar especialidad_codigo como FK; catálogos completos, etiquetas fuente preservadas.
4. Importación idempotente sin meter duplicados al reejecutar: claves de origen estables, inclusive posición de fila del historial sin ID. Validar BOM, delimitadores, claves y fechas. No inventar timestamps de cancelación.
5. Mantener agenda original y escenarios de demo aislados o reiniciables; no alterar los CSV ni falsear indicadores.
6. Prueba real de concurrencia, intervalos y auditoría sigue siendo obligatoria para diferenciar la entrega.

## Handoff de inicio para agentes

| Tarea | Responsable | Salida verificable |
|---|---|---|
| D1-BE-01 | Codex | Modelo relacional y migración; reglas de seed de 12 archivos; reporte de importación; IDs de catálogo y centros. |
| D1-BE-02 | Codex | CONTRATO propuesto de cita, cupo, ranking, oferta y errores, con casos JSON de fixture. |
| D1-FE-01 | Claude Code | Diseño original de centro de operaciones y navegación; UI con mocks del contrato aprobado, fecha reloj demo visible. |
| D1-FE-02 | Claude Code | Componentes de estados, catálogos y explicación de elegibilidad; casos guiados CIT-0068, CIT-0088, CIT-0049. |
| D1-INT-01 | Gustavo | Validar stack, contrato, claves y alcance; crear repo/worktrees; aprobar expectativas de pruebas y política de canceladas importadas. |

**Puerta D1:** datos validados, modelo y contrato aprobados, importación reproducible, catálogo de pruebas acordado; no dar por completada la puerta sin ejecución de los comandos y pruebas del proyecto. 

**Pendiente:** iniciar repositorio y ejecutar agentes; confirmar modalidad y fecha de entrega oficial y stack definitivo. No se ha modificado ni ejecutado una aplicación.
