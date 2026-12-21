# BE-17 — Cuentas nominales por médico

21-12-2026. Base validada anterior: 002ccbb (BE-16). BE-17 aprobado mediante suite integrada ejecutada por Gustavo, proyecto aislado medislot-be07-8eb0b095 (21-12-2026).

La demostración conserva una sola contraseña de entorno MEDISLOT_DEMO_PASSWORD para secretaría, jefatura y médicos. Cada cuenta tiene su propio identificador, hash con sal, sesión, profesional y centro; el servidor deriva los permisos de la sesión, no del encabezado de actor. No se afirma que las credenciales compartidas sean apropiadas para usuarios reales.

## Usuarios de demo

| PROF | Nombre ficticio | Usuario nominal |
|---|---|---|
| PROF-01 | Felipe Vidal Lagos | medico.felipe.vidal |
| PROF-02 | Tomás Araya Campos | medico.tomas.araya |
| PROF-03 | Javier Vega Muñoz | medico.javier.vega |
| PROF-04 | Javier Vidal Navarro | medico.javier.vidal |
| PROF-05 | Paula Fuentes Rojas | medico.paula.fuentes |
| PROF-06 | Fernanda Muñoz Leiva | medico.fernanda.munoz |
| PROF-07 | Diego Araya Vega | medico.diego.araya |
| PROF-08 | Camila Vega Araya | medico.camila.vega |

Generados de los perfiles sintéticos existentes: primer nombre y apellido paterno, minúsculas, sin diacríticos, separados por punto y con prefijo medico. Si se repite el nombre, se agrega el PROF al nuevo usuario sin renombrar al ya existente. No se modifican los nombres completos visibles, IDs MED-PROF, relaciones ni registros históricos.

El arranque cambia los nombres técnicos conocidos de los médicos existentes al usuario nominal, manteniendo sus IDs, hashes (salvo cambio explícito de la contraseña demo) y sesiones. Los alias medico.demo (PROF-01) y medico.prof-02.demo ... medico.prof-08.demo siguen funcionando por compatibilidad con pruebas y frontend antiguo; resuelven a la misma cuenta, no crean otros usuarios. Mostrar y documentar los nuevos nombres. Secretaría y jefatura conservan sus usuarios previos.

## Restricción de datos y API

Migración 202612210002_DoctorIdentityConstraintSchema: índice único ux_demo_user_professional en ProfessionalId no nulo de DemoUsers. No altera las citas, fichas o usuarios existentes. El seed rechaza una identidad existente con vínculo de rol/centro/profesional inesperado, sin reasignar permisos. /api/auth/login recibe el usuario nominal con el payload existente {usuario,contrasena}; /api/auth/me mantiene su respuesta actual; no requiere actualizar OpenAPI. No se expone ningún secreto en el contrato.

Pruebas: .\backend\verify-be07-auth.ps1 -IncludeClinical -IncludeVisit. Comprueba los 8 usuarios nominales y sus aliases, todos con la misma contraseña demo, aislamiento de agenda, búsqueda, acceso a visita ajena, actor de sesión, hash único por cuenta y restricción de base. Además simula los logins técnicos antiguos únicamente en la base aislada de pruebas y verifica su actualización al reiniciar, sin perder la sesión. Evidencia: Docker compiló, PostgreSQL healthy, PASS ocho nombres y aliases, ámbito de agenda/búsqueda/visita, hashes distintos, índice único, actualización al reiniciar y sesión conservada. También pasó BE-16, búsqueda, recuperación, ficha, cierre médico, CSRF y logout; contenedores aislados detenidos. No se ejecutó ni desplegó Render.

Claude: usar estos nombres en ayudas de login, fixtures y selección de usuarios demo; no exponer contraseñas en código, ni cambiar permisos. Los alias se mantienen para pasar pruebas de versiones anteriores.
