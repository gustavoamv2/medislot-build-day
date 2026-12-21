# MediSlot v1.6 - candidato local de publicación

Fecha: 21-12-2026. Rama `candidate/medislot-v1.6`, worktree `medislot-candidate-v16`. Promoción e integración local autorizadas por Gustavo tras la confirmación de Claude. **No hay autorización de push, actualización de release/render o despliegue.**

## Trazabilidad

- Base release/render: `5aab4ab` (con ajuste de puerto/startup y CI `946dcdb`).
- Backend validado: `c83e5df`; merge `02fb3e9`.
- Frontend validado por Claude: `94721b9`; merge `110ca6b`.
- Contrato canónico y tipos regenerados: `175b618`. OpenAPI 3.1.0 / versión 1.6.0. SHA LF `44DCA1E72652168F24098A069383F8C58A853DFE79B4B6A2C45FB679E899FCB4`, equivalente a SHA CRLF aprobada `AA9606582BD44FB38145DF2CE01A2E9389EB5FF1F359D9AA125DB7D86819B2E0`. Propuesta y contrato canónico tienen el mismo blob Git.
- Smoke de imagen completa: `0aba4d2`.
- Único conflicto resuelto: `backend/MediSlot.Api/Program.cs`; se conservó binding PORT, mensajes de arranque sin credenciales, detección de estados históricos futuros sin reescritura y filtro de logs. CI, Dockerfile.hosted, datos fuente y ajustes de release quedaron intactos.
- Se conserva el worktree de Claude con sus dos cambios locales históricos de contrato, sin reset ni overwrite. Único cambio frontend respecto de su commit: regeneración de `esquema.ts` canónico, idéntico a `esquema-v16.ts` tras normalizar finales de línea. No se modificaron componentes Angular ni pruebas de Claude.

## Evidencia disponible

| Comprobación | Resultado |
|---|---|
| BE-01 a BE-21, migración, TLS, límites y seguridad | PASS informado por Gustavo para backend previo (ver HANDOFF-BE21); no repetido tras merge |
| API 5088 sin alterar PostgreSQL | PASS informado por Gustavo |
| FE-10 a FE-16, BE-19/20 UI | 216 unitarias, 46 E2E reales, 1 legacy omitida, axe sin violaciones, 375 px sin desborde (informe Claude en 94721b9) |
| Contrato canónico v1.6 y referencias | PASS 264 referencias resueltas; openapi-typescript 7.13.0, salida idéntica a tipos de Claude |
| TypeScript aplicación y specs sobre candidata | PASS tsc --noEmit |
| Angular production sobre candidata | PASS 498.33 kB inicial, 130.01 kB transferencia estimada; ausencia de marcador MOCK_NO_IMPLEMENTADO |
| Integridad de historial y datos | PASS cuatro commits de referencia ancestros; sin diff en data, CI, Dockerfile.hosted ni render.yaml |
| Sintaxis smoke PowerShell y patrón de asset | PASS estático, verificado contra index.html generado |
| Regresión de imagen candidata / hosted smoke completo | PENDIENTE: proceso Codex sin permiso de Docker ni SDK .NET; disco C: ~1.19 GB libre |
| HTTPS real de Render | PENDIENTE, requiere autorización de publicación |

La compilación frontend se realizó con dependencias existentes mediante un junction temporal retirado al finalizar; CI=true evita recrear la caché local. No se instalaron dependencias ni se borraron datos Docker. La caché Angular regenerada por Claude se limpió nuevamente conforme a la autorización de Gustavo (aprox. 1.08 GB recuperados).

## Verificación en PowerShell (Gustavo)

Antes de ejecutar, liberar espacio de Windows; se recomiendan 10 GB para el build Docker multi-stage. No utilizar prune de volúmenes ni eliminar las bases existentes. Llegar al PASS de ambas puertas antes de autorizar publicar. Los flujos reservan puertos aislados, no modifican el API 5088 ni Render.

```powershell
cd "C:\Users\gmolina.ext\Documents\Codex\2026-12-16\new-chat-3\medislot-candidate-v16"
$git = "C:\Users\gmolina.ext\AppData\Local\Programs\Git\cmd\git.exe"
$safe = "safe.directory=C:/Users/gmolina.ext/Documents/Codex/2026-12-16/new-chat-3/medislot-candidate-v16"
& $git -c $safe status --short --branch
& $git -c $safe log -5 --oneline
Get-PSDrive C
docker system df
if ((Get-PSDrive C).Free -lt 10GB) { throw "Liberar espacio antes de compilar Docker." }
.\backend\verify-be10-regression.ps1 -IncludeVisit -IncludeRateLimit
$sha = (& $git -c $safe rev-parse --short HEAD).Trim()
$image = "medislot-hosted:candidate-v16-$sha"
docker build -f Dockerfile.hosted -t $image .
if ($LASTEXITCODE -ne 0) { throw "Build de imagen candidata falló." }
.\backend\verify-be21-hosted-tls.ps1 -ValidatedImage $image -IncludeFrontend
```

El smoke completo crea PostgreSQL TLS en proyecto Compose aleatorio, con contraseñas efímeras y API loopback:5092. Comprueba Angular y deep link, asset de producción, modo clínico, anti-indexación, CSRF, cookies, multicentro, reset deshabilitado, TLS de PostgreSQL (cero conexiones no cifradas) y logout. Libera contenedores y redes sin borrar volúmenes. No es HTTPS externo, ni prueba E2E de navegador, ni autoriza publicación. Las pruebas BE-21 de upgrade ya pasaron con sus imágenes originales; mantenerlas y repetir sobre la imagen API candidata compatible si se altera la persistencia.

## Después del PASS

Confirmar el commit exacto, revisar migraciones y respaldo/rollback de base Render. Solicitar autorización explícita para avanzar release/render y push/deploy. Después, validar HTTPS, sesión, privacidad, búsqueda, notificaciones, segundo centro y autoría en el entorno publicado. No resetear Render.
