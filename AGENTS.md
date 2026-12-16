# MediSlot — instrucciones de colaboración

Leer docs/DECISIONES_D1.md, docs/DIAGNOSTICO.md, docs/PROPUESTA_V2.md y contracts/openapi.yaml. Los archivos data/ son fuente de valores y reglas. Trabajar en worktrees y ramas separadas: Codex escribe backend/; Claude Code escribe frontend/ y tests/e2e/ asignados; documentación/contrato/infra compartidos solo bajo aprobación de Gustavo. No modificar data/, main ni el contrato unilateralmente. No desplegar sin aprobación. No crear datos clínicos reales. No usar LLM para ranking. Ejecutar pruebas y declarar resultados veraces. Si hay conflicto, informar antes de modificar código ajeno.

Prioridad R1–R7 y CA1–CA5. Angular 19 standalone + CDK, CSS propio; no Ionic. ASP.NET Core y EF Core/PostgreSQL propuestos. Manual de agenda fuera de alcance. Reloj y demás reglas en backend. No simular resultados de criterios de aceptación en modo integrado. Limitar mocks al entorno dev.

Cada avance debe indicar tarea, archivos, casos cubiertos, pruebas ejecutadas, resultados, bloqueos y cambios de contrato. No hacer merge a main.
