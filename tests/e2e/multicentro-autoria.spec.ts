import { expect, panelCita, test } from './apoyo';

/**
 * BE-19 y BE-20 contra el API real, sin mocks: secretaría con dos centros y autoría con nombre y rol.
 * Todos los datos son ficticios del servidor de demo.
 */
const FECHA = '2026-12-16';

test('Daniela cambia a Ñuñoa en la misma sesión y ve solo sus profesionales, boxes y citas de demo', async ({ page, api }) => {
  test.skip(!api.clinico, 'El segundo centro existe solo en modo clínico.');
  const { centros } = await api.leer<{ centros: { id: string }[] }>('/api/auth/me');
  test.skip(centros.length < 2, 'El API no tiene BE-19 (secretaria.demo con un solo centro).');

  await page.goto(`/agenda?fecha=${FECHA}`);
  await expect(page.locator('#centro option')).toHaveText([/Providencia/, /Ñuñoa/]);
  await page.locator('#centro').selectOption('CEN-02');

  await expect(page.locator('#filtro-profesional option:not([value=""])')).toHaveCount(2);
  await expect(page.locator('#filtro-box option:not([value=""])')).toHaveCount(2);
  await expect(page.getByText('Tomás Soto Araya').first()).toBeVisible();
  await page.locator('[data-cita="CIT-DEMO-C02-001"]').click();
  const panel = panelCita(page);
  await expect(panel.getByRole('heading', { name: 'Cita CIT-DEMO-C02-001' })).toBeVisible();
  await expect(panel).toContainText('Demo simulada');
  await expect(panel.getByTestId('historial-estados')).toContainText('Sin cambios de estado registrados en MediSlot.');

  // Volver a Providencia no arrastra la cita ni los filtros de Ñuñoa.
  await page.locator('#centro').selectOption('CEN-01');
  await expect(panel).toHaveCount(0);
  await expect(page.locator('#filtro-profesional option:not([value=""])')).toHaveCount(8);
});

test('una secretaria de un solo centro no ve Ñuñoa y el servidor le niega ese centro', async ({ page, api }) => {
  test.skip(!api.clinico, 'Solo en modo clínico.');
  await api.cambiarA('secretaria2.demo');
  await page.goto(`/agenda?fecha=${FECHA}`);
  await expect(page.locator('#centro option')).toHaveText([/Providencia/]);
  const r = await api.http.get('/api/agenda', { params: { fecha: FECHA, centroId: 'CEN-02' } });
  expect(r.status()).toBe(403);
});

test('el historial de la cita nombra a quien hizo cada cambio, con su rol (BE-20)', async ({ page, api }) => {
  test.skip(!api.clinico, 'Solo en modo clínico.');
  expect((await api.mover('CIT-0050', FECHA, 'llego')).ok()).toBe(true);
  const { citas } = await api.leer<{ citas: { id: string; historialEstados?: unknown[] }[] }>(
    '/api/agenda', { fecha: FECHA, centroId: 'CEN-01' });
  test.skip(!citas.find((c) => c.id === 'CIT-0050')?.historialEstados, 'El API no tiene BE-20.');

  await page.goto(`/agenda?fecha=${FECHA}&centro=CEN-01&cita=CIT-0050`);
  const historial = panelCita(page).getByTestId('historial-estados');
  await expect(historial.locator('li').last()).toContainText('Llegó');
  await expect(historial.locator('li').last()).toContainText('Daniela Montes Rojas (Secretaría)');
});
