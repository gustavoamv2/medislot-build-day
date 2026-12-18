import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

/**
 * FE-08 contra el API clínico (puerto 5088): accesibilidad, diseño adaptable y autoridad del servidor,
 * con cada perfil. Solo lecturas: no cambia citas ni reinicia datos.
 * Requiere MEDISLOT_DEMO_PASSWORD; nunca se escribe en el código ni en los reportes.
 */
const CONTRASENA = process.env['MEDISLOT_DEMO_PASSWORD'];
const ANCHOS = [1440, 768, 375];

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

/** Navega dentro de la app (sin recargar) y espera a que la sección termine de cargar. */
async function visitar(page: Page, ruta: string): Promise<void> {
  await page.goto(ruta);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/^Cargando/)).toHaveCount(0, { timeout: 15_000 });
}

async function revisar(page: Page, ruta: string): Promise<string[]> {
  const hallazgos: string[] = [];
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await visitar(page, ruta);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    for (const v of violations) hallazgos.push(`${ruta} @${ancho}: ${v.id} ${v.nodes.map((n) => n.target).join(', ')}`);
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (desborde > 1) hallazgos.push(`${ruta} @${ancho}: desborde horizontal de ${desborde}px`);
  }
  return hallazgos;
}

test('secretaría: todas sus secciones son accesibles y se adaptan a 1440, 768 y 375 px', async ({ page }) => {
  test.setTimeout(180_000);
  await ingresar(page, 'secretaria.demo');
  const agenda = await (await page.request.get('/api/agenda', { params: { fecha: '2026-12-16', centroId: 'CEN-01' } })).json();
  const pacienteId: string = agenda.citas[0].pacienteId;
  const hallazgos: string[] = [];
  for (const ruta of ['/agenda', '/espera', '/cupos', '/recordatorios', `/pacientes/${pacienteId}`, '/sin-permiso']) {
    hallazgos.push(...(await revisar(page, ruta)));
  }
  expect(hallazgos).toEqual([]);
});

test('médico: su agenda, el paciente y la ficha son accesibles y se adaptan', async ({ page }) => {
  test.setTimeout(180_000);
  await ingresar(page, 'medico.demo');
  await expect(page.getByTestId('cita-medico').first()).toBeVisible();
  const enlace = await page.getByTestId('abrir-ficha').first().getAttribute('href');
  const pacienteId = enlace!.split('/')[2];
  const hallazgos: string[] = [];
  for (const ruta of ['/mi-agenda', `/pacientes/${pacienteId}`, `/pacientes/${pacienteId}/ficha`]) {
    hallazgos.push(...(await revisar(page, ruta)));
  }
  expect(hallazgos).toEqual([]);

  // El aviso de cambio de sección es solo para lectores de pantalla: no debe verse en la página.
  await page.getByRole('link', { name: 'Mi agenda' }).click();
  const anuncio = page.locator('.cdk-live-announcer-element');
  await expect(anuncio).toHaveText('Mi agenda · MediSlot');
  expect((await anuncio.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
});

test('jefatura: el panel es accesible y se adapta', async ({ page }) => {
  test.setTimeout(120_000);
  await ingresar(page, 'jefatura.demo');
  expect(await revisar(page, '/panel')).toEqual([]);
});

test('el servidor, no el menú, decide quién ve datos de pacientes', async ({ page }) => {
  await ingresar(page, 'secretaria.demo');
  const agenda = await (await page.request.get('/api/agenda', { params: { fecha: '2026-12-16', centroId: 'CEN-01' } })).json();
  const pacienteId: string = agenda.citas[0].pacienteId;
  // Secretaría: datos administrativos sí, ficha clínica nunca.
  expect((await page.request.get(`/api/pacientes/${pacienteId}/resumen`)).status()).toBe(200);
  expect((await page.request.get(`/api/pacientes/${pacienteId}/ficha`)).status()).toBe(403);

  await page.getByTestId('cerrar-sesion').click();
  await ingresar(page, 'jefatura.demo');
  // Jefatura: solo agregados, ninguna identidad.
  expect((await page.request.get(`/api/pacientes/${pacienteId}/resumen`)).status()).toBe(403);
  expect((await page.request.get('/api/medicos/me/agenda', { params: { fecha: '2026-12-16', centroId: 'CEN-01' } })).status()).toBe(403);
});
