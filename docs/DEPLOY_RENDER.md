# MediSlot: demo en Render

Entorno de demostración con datos exclusivamente ficticios, no software clínico autorizado para producción. Aplicación Angular de producción y ASP.NET Core 8 en el mismo origen HTTPS. PostgreSQL 16 administrado, en red privada. No se expondrá Docker Desktop, localhost ni PostgreSQL local.

## Preparar la rama de entrega

1. Crear un repositorio **privado y vacío** en GitHub (sin README). Conservar las ramas y worktrees de desarrollo existentes.
2. Desde `medislot-codex`, ejecutar `./backend/prepare-render-release.ps1`. El script confirma las ramas y la igualdad de contratos, prepara un commit backend y crea `release/render` en `medislot-render`. No hace merge a main ni push. Si hay conflicto, detenerse e inspeccionar.
3. Desde `medislot-render`, validar el build completo: `docker build -f Dockerfile.hosted -t medislot-hosted:local .`. No publicar si falla. La imagen requiere `DATABASE_URL` privado y `Auth__DemoPassword` nuevo, de al menos 20 caracteres. No reutilizar la contraseña local.
4. Publicar solo la rama `release/render` en el repositorio privado recién creado (`git remote add origin <URL>` si no existe; `git push -u origin release/render`). No publicar secretos.

## Render

1. Crear cuenta en Render, conectar GitHub y conceder acceso únicamente al repositorio privado de MediSlot.
2. Crear un Blueprint seleccionando `release/render` y el archivo `render.yaml`. Revisar que ambos servicios estén en plan free, sin cargos adicionales, y confirmar.
3. Esperar a que terminen el build, migraciones, seed y health check `/health`. Render generará una contraseña de demo aleatoria como variable de entorno. Guardarla y compartirla exclusivamente con evaluadores por canal privado; no pegarla en código o capturas.
4. Abrir la URL HTTPS que Render asigna. Verificar login de `secretaria.demo`, `medico.demo` y `jefatura.demo`, permisos, agenda, cupos, ficha y cierre de atención. Verificar que sin sesión el API devuelve 401 y que la cookie de sesión contiene Secure, HttpOnly y SameSite=Strict.

## Límites de la demo pública

- No se permite modo legacy ni reset/reloj/escenarios destructivos en el servicio alojado y compartido. El laboratorio local conserva esos escenarios y los cinco criterios de aceptación reproducibles. La base se inicia en el reloj simulado de referencia. La aceptación CA3 y el replay de CA1–CA5 siguen demostrables en el laboratorio aislado.
- Todas las cuentas demo comparten el secreto generado; no enviar a usuarios ajenos al proceso. El servicio no es multi-tenant ni está diseñado para almacenar información real. Rotar contraseña desde Render después de la evaluación.
- Render Free puede suspender el servicio por inactividad y la base de datos gratuita tiene vencimiento. Verificar disponibilidad antes de la defensa; si el plazo supera el free tier, migrar a un plan aprobado. Ningún gasto está autorizado automáticamente.
- No afirmar publicación exitosa hasta verificar la URL real desde un navegador y el estado de PostgreSQL.
