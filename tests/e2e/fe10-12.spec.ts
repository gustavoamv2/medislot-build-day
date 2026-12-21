import { expect, test } from './apoyo';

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

test('FE-11: la secretaría busca por PAC y abre la cita en la agenda', async ({ page, api }) => {
  const r = await api.http.get('/api/pacientes/busqueda', { params: { q: 'PAC-1' } });
  test.skip(r.status() === 404 || r.status() === 403,
    `El servidor aún no publica GET /api/pacientes/busqueda (respondió ${r.status()}).`);
  await page.goto('/pacientes');
  await page.getByLabel('Código PAC, nombre o apellido').fill('pac-1');
  const fila = page.locator('tbody tr').first();
  await expect(fila).toContainText('PAC-1');
  await fila.getByTestId('abrir-cita').click();
  await expect(page).toHaveURL(/\/agenda/);
  await expect(page.getByRole('complementary')).toBeVisible();
});
