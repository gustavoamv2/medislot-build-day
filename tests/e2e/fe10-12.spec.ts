import { type Api, expect, test } from './apoyo';

/**
 * FE-10 a FE-12 contra el API. FE-11 depende de GET /api/pacientes/busqueda, propuesto a Codex:
 * mientras el servidor no lo publique, esa prueba se omite y lo dice.
 */
const tarjeta = (page: import('@playwright/test').Page, estado: string) => page.locator(`button[data-estado=${estado}]`);
const citas = (page: import('@playwright/test').Page) => page.locator('button[data-cita]');

test('FE-10: las tarjetas de estado filtran la agenda y se combinan con el profesional', async ({ page }) => {
  await page.goto('/agenda');
  await expect(citas(page).first()).toBeVisible();
  const total = await citas(page).count();
  const atendidas = Number(await tarjeta(page, 'atendida').locator('.numero').textContent());

  await tarjeta(page, 'atendida').click();
  await expect(tarjeta(page, 'atendida')).toHaveAttribute('aria-pressed', 'true');
  await expect(citas(page)).toHaveCount(atendidas);
  await expect(page.getByTestId('resumen-filtro')).toContainText(`${atendidas} de ${total} citas · Atendida`);
  await expect(tarjeta(page, 'atendida').locator('.numero')).toHaveText(String(atendidas));

  // Con teclado: Enter sobre la tarjeta activa quita el filtro.
  await tarjeta(page, 'atendida').focus();
  await page.keyboard.press('Enter');
  await expect(tarjeta(page, 'atendida')).toHaveAttribute('aria-pressed', 'false');
  await expect(citas(page)).toHaveCount(total);

  await page.getByLabel('Profesional').selectOption({ index: 1 });
  await expect(citas(page).first()).toBeVisible();
  const delProfesional = await citas(page).count();
  const confirmadas = Number(await tarjeta(page, 'confirmada').locator('.numero').textContent());
  await tarjeta(page, 'confirmada').click();
  await expect(citas(page)).toHaveCount(confirmadas);
  expect(confirmadas).toBeLessThanOrEqual(delProfesional);
});

/** BE-12: con un servidor anterior (v1.2) la ruta no existe o no está permitida; la prueba lo dice y se omite. */
const exigirBusqueda = async (api: Api) => {
  const r = await api.http.get('/api/citas/buscar', { params: { q: 'PAC', pagina: '1', tamanoPagina: '1' } });
  test.skip(r.status() === 404 || r.status() === 403,
    `El API aún no tiene GET /api/citas/buscar de BE-12 (respondió ${r.status()}): reinícialo con el backend v1.3.`);
  expect(r.status()).toBe(200);
};

test('FE-11: la secretaría busca por PAC y abre la cita en la agenda de su fecha', async ({ page, api }) => {
  await exigirBusqueda(api);
  await page.goto('/pacientes');
  await page.getByLabel('Código PAC, nombre o apellido').fill('pac-05');
  const fila = page.locator('tbody tr').first();
  await expect(fila).toContainText('PAC-05');
  await expect(page.getByText(/\d+ resultados · Página 1 de \d+/)).toBeVisible();
  const href = await fila.getByTestId('abrir-cita').getAttribute('href');
  const fecha = new URL(href!, 'http://x').searchParams.get('fecha')!;
  await fila.getByTestId('abrir-cita').click();
  await expect(page.getByRole('complementary')).toBeVisible();
  await expect(page.locator('#fecha')).toHaveValue(fecha);

  await page.goto('/pacientes');
  await page.getByLabel('Código PAC, nombre o apellido').fill('zzzzq');
  await expect(page.getByText('No se encontraron pacientes para «zzzzq»')).toBeVisible();
});

test('FE-11: el médico solo encuentra citas propias', async ({ page, api }) => {
  await api.cambiarA('medico.demo');
  await exigirBusqueda(api);
  const r = await (await api.http.get('/api/citas/buscar', { params: { q: 'PAC', tamanoPagina: '100' } })).json();
  expect(r.citas.every((c: { profesional: { profesionalId: string } }) => c.profesional.profesionalId === 'PROF-01')).toBe(true);
  await page.goto('/pacientes');
  await page.getByLabel('Código PAC, nombre o apellido').fill('pac');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await page.locator('tbody tr').first().getByTestId('abrir-cita').click();
  await expect(page.getByTestId('identificacion')).toBeVisible();
});

test('FE-13: el médico va a una fecha y Hoy vuelve al día del reloj del servidor', async ({ page, api }) => {
  await api.cambiarA('medico.demo');
  const hoy = (await (await api.http.get('/api/sistema/reloj')).json()).ahora.slice(0, 10);
  await page.goto('/mi-agenda');
  await expect(page.locator('#fecha')).toHaveValue(hoy);
  await page.locator('#fecha').fill('2026-12-15');
  await expect(page.getByRole('heading', { level: 1, name: 'Mi agenda' })).toBeVisible();
  await expect(page.locator('#fecha')).toHaveValue('2026-12-15');
  await page.getByRole('button', { name: 'Día anterior' }).click();
  await expect(page.locator('#fecha')).toHaveValue('2026-12-14');
  await page.getByRole('button', { name: 'Hoy' }).click();
  await expect(page.locator('#fecha')).toHaveValue(hoy);
});

test('FE-14 y FE-16: columnas con nombre del profesional; secretaría no finaliza atenciones', async ({ page, api }) => {
  const catalogo = await (await api.http.get('/api/catalogos')).json();
  await page.goto('/agenda');
  const encabezado = page.locator('thead th').nth(1);
  await expect(encabezado).toBeVisible();
  const nombres = catalogo.profesionales.map((p: { nombreCompleto?: string }) => p.nombreCompleto).filter(Boolean);
  await expect(encabezado.locator('.profesional')).toHaveText(new RegExp(nombres.join('|')));
  await expect(encabezado.locator('.codigo-prof')).toContainText('PROF-');

  expect((await api.mover('CIT-0050', '2026-12-16', 'llego')).ok()).toBe(true);
  await page.goto('/agenda?fecha=2026-12-16&centro=CEN-01&cita=CIT-0050');
  const panel = page.getByRole('complementary');
  await expect(panel.getByRole('heading', { name: 'Cita CIT-0050' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Marcar como atendida' })).toHaveCount(0);
  await expect(panel).toContainText('El médico registra y finaliza la atención desde su agenda.');
});

test('FE-12: el encabezado de la atención muestra la especialidad que entrega el servidor', async ({ page, api }) => {
  expect((await api.mover('CIT-0050', '2026-12-16', 'llego')).ok()).toBe(true);
  await api.cambiarA('medico.demo');
  const estado = await (await api.http.get('/api/citas/CIT-0050/atencion')).json();
  test.skip(!estado.especialidad, 'El API aún no entrega la especialidad en la atención (BE-13).');
  await page.goto('/mi-agenda');
  await page.locator('a[href^="/mi-agenda/citas/CIT-0050/atencion"]').click();
  const fila = (rotulo: string) =>
    page.getByTestId('identificacion').locator('dl > div').filter({ has: page.getByText(rotulo, { exact: true }) }).locator('dd');
  await expect(fila('Especialidad')).toHaveText(estado.especialidad.valor);
  await expect(fila('Centro médico')).not.toHaveText('No disponible');
  await expect(fila('Fecha de atención')).toHaveText(/16-12-2026 \d\d:\d\d/);
});
