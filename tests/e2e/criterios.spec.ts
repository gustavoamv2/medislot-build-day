import {
  abrirPanelJefatura, cancelarCita, detalleCupo, expect, filasOfertas, liberarYAbrirCupo, ofrecer, panelCita, prepararCaso, responder, test,
} from './apoyo';

const DIA = '2026-12-17';

test('CA1: el cupo de Cardiología recomienda a PAC-022, luego PAC-014 y PAC-031', async ({ page, api }) => {
  await prepararCaso(page, 'CA1');
  await expect(panelCita(page).getByRole('heading', { name: 'Cita CIT-0068' })).toBeVisible();
  await liberarYAbrirCupo(page);

  await expect(detalleCupo(page).locator('.paciente')).toHaveText('PAC-022');
  const siguientes = detalleCupo(page).locator('.siguientes strong');
  await expect(siguientes.nth(0)).toHaveText('PAC-014');
  await expect(siguientes.nth(1)).toHaveText('PAC-031');

  // PAC-070 es de otro centro: nunca es candidato. El API clínico (5088) ni siquiera lo lista entre
  // los no elegibles (no expone pacientes de otro centro); el legado (5083) lo muestra con su motivo.
  await expect(siguientes.filter({ hasText: 'PAC-070' })).toHaveCount(0);
  await expect(detalleCupo(page).locator('.paciente')).not.toHaveText('PAC-070');
  if (api.clinico) {
    await expect(detalleCupo(page).getByText('PAC-070')).toHaveCount(0);
    return;
  }
  await detalleCupo(page).getByText('No elegibles').click();
  await expect(detalleCupo(page).locator('details li').filter({ hasText: 'PAC-070' })).toBeVisible();
});

test('CA2: al rechazar PAC-022 sigue PAC-014 y quedan registradas ambas ofertas', async ({ page }) => {
  await prepararCaso(page, 'CA2');
  await liberarYAbrirCupo(page);

  await ofrecer(page, 'PAC-022');
  await responder(page, 'PAC-022', 'Rechazó');
  // El servidor ofrece solo al siguiente: no hace falta volver a pulsar «Ofrecer».
  await expect(detalleCupo(page).locator('.paciente')).toHaveText('PAC-014');
  await expect(filasOfertas(page)).toHaveCount(2);
  await responder(page, 'PAC-014', 'No contestó');
  await expect(detalleCupo(page).getByText('Oferta en curso para PAC-031')).toBeVisible();

  await expect(filasOfertas(page)).toHaveCount(3);
  await expect(filasOfertas(page).filter({ hasText: 'PAC-022' })).toContainText('Rechazó');
  await expect(filasOfertas(page).filter({ hasText: 'PAC-014' })).toContainText('No contestó');
});

test('CA3: cancelar a 30 minutos no genera un cupo', async ({ page, api }) => {
  await prepararCaso(page, 'CA3');
  await expect(page.getByTestId('reloj')).toContainText('09:30');
  await cancelarCita(page);
  await expect(panelCita(page)).toContainText('No se liberó un cupo.');
  await expect(panelCita(page)).toContainText('Cancelada');

  await page.getByRole('link', { name: 'Cupos liberados' }).click();
  await expect(page.getByText('No hay cupos liberados para este día')).toBeVisible();
  expect(await api.cupos(DIA)).toEqual([]);
  expect((await api.cita('CIT-0068', DIA)).estado).toBe('cancelada');
});

test('CA4: una cita atendida no ofrece cambios y el servidor rechaza no_asistio', async ({ page, api }) => {
  await prepararCaso(page, 'CA4');
  await expect(panelCita(page).getByRole('heading', { name: 'Cita CIT-0001' })).toBeVisible();
  await expect(panelCita(page)).toContainText('Esta cita no admite más cambios.');
  await expect(panelCita(page).getByRole('region', { name: 'Acciones de la cita' }).getByRole('button')).toHaveCount(0);

  const r = await api.mover('CIT-0001', '2026-12-16', 'no_asistio');
  expect(r.status()).toBe(409);
  expect((await r.json()).codigo).toBe('TRANSICION_INVALIDA');
  expect((await api.cita('CIT-0001', '2026-12-16')).estado).toBe('atendida');
});

test('CA5: PAC-052 aparece con riesgo por sus ausencias del 05-10 y 20-11', async ({ page }) => {
  await prepararCaso(page, 'CA5');
  await expect(page.locator('[data-cita=CIT-0049]')).toContainText('Riesgo');
  await expect(panelCita(page)).toContainText('2 inasistencias en los últimos 90 días: 05-10-2026, 20-11-2026');
});

test('Dermatología: PAC-060 queda excluido por horario y PAC-061 es el primero', async ({ page }) => {
  await prepararCaso(page, 'DERMATOLOGIA');
  await liberarYAbrirCupo(page);
  await expect(detalleCupo(page).locator('.paciente')).toHaveText('PAC-061');
  await detalleCupo(page).getByText('No elegibles').click();
  await expect(detalleCupo(page).locator('details li').filter({ hasText: 'PAC-060' })).toContainText('CIT-0086');
});

test('aceptar una oferta crea la cita y el panel de jefatura lo refleja', async ({ page, api }) => {
  await prepararCaso(page, 'CA1');
  await liberarYAbrirCupo(page);
  await ofrecer(page, 'PAC-022');
  await responder(page, 'PAC-022', 'Aceptó');
  await detalleCupo(page).getByRole('link', { name: 'Ver en la agenda' }).click();
  await expect(panelCita(page)).toContainText('PAC-022');
  await expect(panelCita(page)).toContainText('Agendada');
  expect((await api.cita('CIT-0068', DIA)).estado).toBe('cancelada');
  expect((await api.cupos(DIA)).map((c) => c.estadoGestion)).toEqual(['recuperado']);

  // Los totales se leen como secretaría: jefatura no consulta la agenda.
  const { totales } = await api.leer<{ totales: Record<string, number> }>('/api/agenda', { fecha: DIA, centroId: 'CEN-01' });
  const pedidos: string[] = [];
  page.on('request', (r) => pedidos.push(new URL(r.url()).pathname));
  await abrirPanelJefatura(page, api);
  await expect(page.locator('[data-indicador=tasa]')).toHaveText('100 %');
  await page.getByLabel('Desde').fill(DIA);
  await page.getByLabel('Hasta').fill(DIA);
  for (const [estado, total] of Object.entries(totales)) {
    await expect(page.locator(`.barras [data-estado=${estado}] .valor`)).toHaveText(String(total));
  }
  expect(pedidos).not.toContain('/api/agenda');
});

test('registrar un recordatorio queda guardado en el servidor', async ({ page }) => {
  await page.goto('/recordatorios');
  const fila = page.locator('[data-cita=CIT-0049]');
  await expect(fila).toContainText('PAC-052');
  await fila.getByRole('button', { name: 'Contestó', exact: true }).click();
  await expect(fila).toContainText('Registrado 16-12-2026 12:00');
  await page.reload();
  await expect(fila).toContainText('Contestó');
  await expect(fila.getByRole('button')).toHaveCount(0);
});
