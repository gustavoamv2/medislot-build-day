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

**Estado:** BE-01 estructura, importador y migración, no API de negocio aún. En la sesión de Codex el acceso al daemon Docker fue denegado aunque el usuario verificó hello-world desde PowerShell; no se han ejecutado compilación, seed o pruebas. La migración fue redactada manualmente y requiere verificar compatibilidad con EF y PostgreSQL. El contrato no cambió. BE-02 depende de confirmar arranque/seed.
