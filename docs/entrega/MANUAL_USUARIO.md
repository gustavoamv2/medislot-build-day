# Manual breve y recorrido de evaluación

Los perfiles y contraseña común de demo se encuentran en el [README](../../README.md). Todos los nombres y fichas son ficticios. No ingresar información real. La app publicada es compartida; no ejecutar todos los casos destructivos repetidamente en ella.

## Secretaría

1. Ingresar como `secretaria.demo`.
2. Abrir Agenda; usar selector de centro, fecha, profesional, box y tarjetas de estado. Daniela está autorizada a ambos centros. Los contadores conservan el contexto sin filtro de estado.
3. Usar Buscar pacientes con código PAC parcial/completo o nombre; abrir el resultado para ver la fecha y el profesional correcto. Consultar el detalle y su procedencia; datos históricos desconocidos se muestran no disponibles, no fabricados.
4. Seleccionar una cita confirmada y usar únicamente una acción permitida. La llegada, inasistencia o atención futura están bloqueadas por el reloj de negocio. Para recuperar un cupo, cancelar con al menos una hora de anticipación.
5. En Cupos liberados abrir el cupo y consultar candidato recomendado, prioridad, antigüedad y elegibilidad. Iniciar Oferta, registrar aceptó/rechazó/no contestó. El rechazo/no respuesta prepara la siguiente oferta elegible. Una aceptación genera la nueva cita; verificar su agenda y su historial.
6. En Recordatorios, revisar la marca de riesgo y registrar la respuesta de un contacto simulado. No hay envío de llamadas o mensajes.
7. `secretaria2.demo` se restringe a Providencia. Cambiar el centro manualmente en la solicitud no amplía permisos.

## Médico

1. Ingresar con el usuario nominal del profesional (por ejemplo `medico.felipe.vidal`).
2. Abrir Mi agenda; navegar por fecha y usar la búsqueda. No puede ver citas de otro profesional.
3. Abrir los avisos de la campana; leer avisos nuevos y acceder a la cita relacionada.
4. Consultar ficha simulada únicamente dentro de la relación asistencial autorizada. Ver especialidad, centro, fecha y autoría.
5. Si la secretaria registró la llegada, completar una atención ficticia con los campos obligatorios y finalizar. La nota cerrada no se sobreescribe. No registrar tratamientos reales.
6. Cerrar sesión al finalizar.

## Jefatura

Ingresar como `jefatura.demo`. Consultar el panel de reportes y filtrar por fecha/especialidad/centro autorizado. Revisar cupos liberados y recuperados, tasa, horas, ofertas, cancelaciones tardías e inasistencias. No se habilitan agendas o fichas individuales para jefatura. La tasa de recuperación es sin datos cuando no existen cupos liberados; no inventa un porcentaje.

## Recorrido de defensa sugerido (3–5 minutos opcionales)

- Problema: capacidad perdida mientras existe lista de espera; la cifra de cerca de 1 de cada 5 horas proviene del enunciado, no de un impacto medido por MediSlot.
- Mostrar agenda y riesgo PAC-052; buscar una cita por PAC.
- En **laboratorio aislado**, cancelar CIT-0068, explicar el orden, rechazar PAC-022 y aceptar PAC-014. Mostrar dos ofertas y cita de reemplazo.
- Mostrar el panel de jefatura reconciliado y el aviso de médico. Explicar los bloqueos de centro, horario, estado y concurrencia.
- Cerrar con cómo se verificaron CA1–CA5 y la propuesta de escalamiento a 5.000 personas. No prometer ahorro económico o capacidad realizada sin medición.
