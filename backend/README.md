# BE-01: persistencia y seed

Desde la raíz de **medislot-codex**:

```powershell
docker compose -f backend/compose.yml up --build -d
docker compose -f backend/compose.yml logs api
Invoke-RestMethod http://localhost:5080/health
docker compose -f backend/compose.yml exec -T db psql -U medislot -d medislot -c 'SELECT (SELECT count(*) FROM "Appointments") AS citas, (SELECT count(*) FROM "WaitEntries") AS espera, (SELECT count(*) FROM "AttendanceHistory") AS historial, (SELECT count(*) FROM "Patients") AS pacientes, (SELECT count(*) FROM "Slots") AS cupos;'
```

Esperado (no comprobado aún): citas 153, espera 40, historial 396, pacientes 132, cupos 0. Reiniciar solo api y repetir conteo; el seed idempotente no modifica el estado operacional. La aplicación arranca después de una migración EF Core explícita y una importación validada dentro de transacción, con recibo del hash de los 12 fuentes. El duplicado histórico se conserva por fila. PostgreSQL exige btree_gist; el usuario local de Compose puede crear la extensión. En producción requeriría aprobación del DBA. La base de datos no publica puerto en el host; API local en 127.0.0.1:5080. Credenciales predeterminadas únicamente para desarrollo local, nunca para despliegue.

No destruir el volumen para repetir el seed. Para parar: `docker compose -f backend/compose.yml stop`.

**Evidencia BE-01 (ejecutada por Gustavo):** la imagen compiló, PostgreSQL arrancó, /health devolvió HTTP 200 y antes/después del reinicio los conteos fueron 153,40,396,132,0,76,2,7,16,346. El log confirmó "Seed ya aplicado; sin cambios." PASS del script.

# BE-02: agenda, reglas y ranking

Implementados GET secretarias, catalogos, reloj, agenda, cupos, candidatos e historial por cupo; POST transiciones y reloj demo. La API de ofertas/respuestas, CA2 y recuperación atómica se completarán en BE-03. El reloj de demo es en memoria y vuelve a su referencia al reiniciar la API. El cambio de reloj actual exige actor y clave, pero su replay persistente está pendiente; no usar como operación de negocio productiva. La lista de cupos vencidos usa una proyección; BE-03 debe cerrar ofertas y estados de forma consistente. La API y los mocks deben usar el puerto 5080 (frontend: MEDISLOT_API_URL=http://localhost:5080).

Verificación de BE-02 (crea dos proyectos Compose aislados, usa puerto 5081, conserva los volúmenes de pruebas y detiene sus contenedores):

```powershell
.\backend\verify-be02.ps1
```

No toca la base de datos normal de demo. Prueba CA1, CA3, CA4, CA5, 60 minutos exactos, centros, conflictos y reintento. CA2 pendiente BE-03. Luego actualizar API normal con `docker compose -f backend/compose.yml up --build -d`. En la sesión de Codex continúa la restricción de acceso al daemon, por lo que la ejecución del nuevo script está pendiente por parte de Gustavo.
