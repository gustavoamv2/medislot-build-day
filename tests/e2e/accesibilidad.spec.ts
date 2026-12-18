import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { type Api, abrirPanelJefatura, detalleCupo, expect, liberarYAbrirCupo, panelCita, prepararCaso, test } from './apoyo';

const TODAS = ['/agenda', '/espera', '/cupos', '/panel', '/recordatorios', '/demo'];
/** Con sesión clínica se revisan las secciones de secretaría; las de jefatura y médico, en calidad-clinica.spec.ts. */
const paginas = (api: Api) => TODAS.filter((r) => !api.clinico || r !== '/panel');

async function sinFaltas(page: Page, donde: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const faltas = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  expect.soft(faltas, donde).toEqual([]);
}

async function abrir(page: Page, ruta: string): Promise<void> {
  await page.goto(ruta);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/^Cargando/)).toHaveCount(0);
}

test('axe no encuentra faltas WCAG A/AA en las secciones', async ({ page, api }) => {
  for (const ruta of paginas(api)) {
    await abrir(page, ruta);
    await sinFaltas(page, ruta);
  }
});

test('axe no encuentra faltas en el panel de cita, el diálogo, el cupo ni el aviso de error', async ({ page, api }) => {
  await prepararCaso(page, 'CA1');
  await expect(panelCita(page)).toBeVisible();
  await sinFaltas(page, 'panel de cita');
  await panelCita(page).getByRole('button', { name: 'Cancelar cita' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await sinFaltas(page, 'diálogo');
  await page.keyboard.press('Escape');
  await liberarYAbrirCupo(page);
  await detalleCupo(page).getByRole('button', { name: 'Ofrecer a PAC-022' }).click();
  await expect(detalleCupo(page).getByText('Oferta en curso para PAC-022')).toBeVisible();
  await sinFaltas(page, 'cupo con oferta');
  await abrirPanelJefatura(page, api);
  await expect(page.getByRole('region', { name: 'Historial de ofertas' })).toBeVisible();
  await sinFaltas(page, 'panel con historial');
  await page.route('**/api/recordatorios?**', (r) => r.abort());
  if (api.clinico) {
    await api.cambiarA('secretaria.demo');
    await page.goto('/recordatorios');
  } else {
    await page.getByRole('link', { name: 'Recordatorios' }).click();
  }
  await expect(page.getByRole('alert')).toBeVisible();
  await sinFaltas(page, 'aviso de error');
});

test('se puede cancelar una cita solo con el teclado, sin perder el foco', async ({ page }) => {
  await prepararCaso(page, 'CA1');
  const titulo = panelCita(page).getByRole('heading', { name: 'Cita CIT-0068' });
  await expect(titulo).toBeFocused();

  const pulsarHasta = async (nombre: string) => {
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab');
      const texto = await page.evaluate(() => document.activeElement?.textContent?.trim());
      if (texto === nombre) return;
    }
    throw new Error(`El tabulador no llegó a «${nombre}»`);
  };
  await pulsarHasta('Cancelar cita');
  await page.keyboard.press('Enter');
  const dialogo = page.getByRole('alertdialog');
  await expect(dialogo.getByRole('button', { name: 'Volver' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialogo).toBeHidden();
  await expect(panelCita(page).getByRole('button', { name: 'Cancelar cita' })).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(dialogo.getByRole('button', { name: 'Volver' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(panelCita(page)).toContainText('Se liberó un cupo.');
  await expect(titulo).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panelCita(page)).toHaveCount(0);
  await expect(page.locator('[data-cita=CIT-0068]')).toBeFocused();
});

test('el enlace para saltar al contenido es lo primero que recibe el foco', async ({ page }) => {
  await abrir(page, '/agenda');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Saltar al contenido' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

for (const width of [375, 768]) {
  test(`a ${width} px ninguna sección se desborda hacia el lado`, async ({ page, api }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const ruta of paginas(api)) {
      await abrir(page, ruta);
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect.soft(sobra, ruta).toBeLessThanOrEqual(0);
    }
  });
}
