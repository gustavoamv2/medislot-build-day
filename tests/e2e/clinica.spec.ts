import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

/**
 * FE-07 contra el API clínico (puerto 5088). Solo lecturas: no cambia citas ni reinicia datos.
 * Requiere MEDISLOT_DEMO_PASSWORD; sin ella las pruebas se omiten y lo dicen.
 */
const CONTRASENA = process.env['MEDISLOT_DEMO_PASSWORD'];

test.beforeEach(async ({ request }) => {
  test.skip((await request.get('/api/auth/me')).status() === 404, 'El servidor no tiene modo clínico (contrato v1.0.1).');
  test.skip(!CONTRASENA, 'Define MEDISLOT_DEMO_PASSWORD para ingresar con los perfiles de prueba.');
});

async function ingresar(page: Page, usuario: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill(usuario);
  await page.getByLabel('Contraseña').fill(CONTRASENA!);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByTestId('usuario-sesion')).toBeVisible();
}

async function sinViolaciones(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
}

test('secretaría ve paciente, médico tratante y origen de la cita, y los datos administrativos', async ({ page }) => {
  await ingresar(page, 'secretaria.demo');
  await page.locator('[data-cita]').first().click();
  const panel = page.getByRole('complementary');
  for (const etiqueta of ['Paciente', 'Médico tratante', 'Origen', 'Agendada el', 'Agendada por']) {
    await expect(panel.getByRole('term').filter({ hasText: new RegExp(`^${etiqueta}$`) })).toBeVisible();
  }
  await panel.getByRole('link', { name: 'Ver datos del paciente' }).click();
  await expect(page.getByTestId('datos-ficticios')).toBeVisible();
  await expect(page.getByTestId('historial-original')).toBeVisible();
  await expect(page.getByTestId('abrir-ficha')).toHaveCount(0);
  await sinViolaciones(page);

  // La ficha es solo del médico: la dirección escrita a mano tampoco entra.
  await page.goto(page.url() + '/ficha');
  await expect(page).toHaveURL(/\/sin-permiso$/);
});

test('el médico revisa su agenda y abre la ficha demostrativa de un paciente propio', async ({ page }) => {
  await ingresar(page, 'medico.demo');
  await expect(page).toHaveURL(/\/mi-agenda$/);
  const citas = page.getByTestId('cita-medico');
  await expect(citas.first()).toBeVisible();
  await expect(page.locator('.acciones button')).toHaveCount(0);
  await sinViolaciones(page);

  await page.getByTestId('abrir-ficha').first().click();
  await expect(page.getByTestId('datos-ficticios')).toContainText('Ficha demostrativa');
  const pestanas = page.getByRole('tab');
  await expect(pestanas).toHaveText(['Resumen', 'Atenciones clínicas (simuladas)', 'Asistencia (original)', 'Antecedentes y resultados']);
  await pestanas.nth(2).click();
  await expect(page.getByRole('tabpanel')).toContainText('Historial original del desafío');
  await sinViolaciones(page);
});
