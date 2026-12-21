import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

/**
 * FE-06 contra el API real. El servidor decide el modo:
 * - legado (contrato v1.0.1, puerto 5083): /api/auth responde 404 y la app lo declara.
 * - clínico (puerto 5088): sesión obligatoria por cookie httpOnly.
 * Ingresar con cada perfil requiere MEDISLOT_DEMO_PASSWORD, la contraseña de prueba que configura
 * quien levanta el API. Nunca se escribe en el código ni en los reportes.
 */
const CONTRASENA = process.env['MEDISLOT_DEMO_PASSWORD'];

async function modo(request: APIRequestContext): Promise<'legado' | 'clinico'> {
  const r = await request.get('/api/auth/me');
  return r.status() === 404 ? 'legado' : 'clinico';
}

async function ingresar(page: Page, usuario: string, contrasena: string): Promise<void> {
  await page.getByLabel('Usuario', { exact: true }).fill(usuario);
  await page.getByLabel('Contraseña').fill(contrasena);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

const menu = (page: Page) => page.getByRole('navigation', { name: 'Secciones' }).getByRole('link');

async function nadaGuardadoEnElNavegador(page: Page): Promise<void> {
  const guardado = await page.evaluate(() => ({
    local: localStorage.length,
    sesion: sessionStorage.length,
    cookieVisible: document.cookie.includes('medislot_session'),
  }));
  expect(guardado).toEqual({ local: 0, sesion: 0, cookieVisible: false });
}

test('sin autenticación en el servidor, la app lo declara y conserva el usuario simulado', async ({ page, request }) => {
  test.skip((await modo(request)) !== 'legado', 'El servidor exige sesión (modo clínico).');
  await page.goto('/');
  await expect(page).toHaveURL(/\/agenda$/);
  await expect(page.getByTestId('sin-autenticacion')).toHaveText('Servidor sin autenticación (contrato v1.0.1)');
  await expect(page.getByLabel('Usuario demo')).toBeVisible();
});

test.describe('modo clínico', () => {
  test.beforeEach(async ({ request }) => {
    test.skip((await modo(request)) !== 'clinico', 'El servidor no publica /api/auth (contrato v1.0.1).');
  });

  test('pide ingresar, recuerda la sección y rechaza credenciales incorrectas sin pistas', async ({ page }) => {
    await page.goto('/cupos');
    await expect(page).toHaveURL(/\/login\?volver=%2Fcupos$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ingresar a MediSlot');
    await expect(page.getByLabel('Perfiles de prueba')).toHaveCount(0);
    await ingresar(page, 'secretaria.demo', 'no-es-la-clave');
    await expect(page.getByRole('alert')).toContainText('Usuario o contraseña incorrectos.');
    await expect(page.getByLabel('Contraseña')).toHaveValue('');
    await nadaGuardadoEnElNavegador(page);
  });

  test('la pantalla de ingreso es accesible', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });

  const PERFILES = [
    {
      usuario: 'secretaria.demo', rol: 'Secretaría', inicio: '/agenda',
      menu: ['Agenda', 'Lista de espera', 'Cupos liberados', 'Recordatorios', 'Buscar pacientes', 'Escenarios demo'],
      vedada: '/panel',
    },
    { usuario: 'medico.demo', rol: 'Médico', inicio: '/mi-agenda', menu: ['Mi agenda', 'Buscar pacientes'], vedada: '/cupos' },
    { usuario: 'jefatura.demo', rol: 'Jefatura', inicio: '/panel', menu: ['Panel de jefatura'], vedada: '/agenda' },
  ];

  for (const perfil of PERFILES) {
    test(`${perfil.usuario}: entra a su sección, ve su menú y cierra la sesión`, async ({ page }) => {
      test.skip(!CONTRASENA, 'Define MEDISLOT_DEMO_PASSWORD para ingresar con los perfiles de prueba.');
      await page.goto('/');
      await expect(page).toHaveURL(/\/login$/);
      await ingresar(page, perfil.usuario, CONTRASENA!);
      await expect(page).toHaveURL(new RegExp(`${perfil.inicio}$`));
      await expect(page.getByTestId('usuario-sesion')).toContainText(perfil.rol);
      await expect(menu(page)).toHaveText(perfil.menu);
      await nadaGuardadoEnElNavegador(page);

      // El menú no es la única barrera: la dirección escrita a mano también se detiene.
      await page.goto(perfil.vedada);
      await expect(page).toHaveURL(/\/sin-permiso$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sin permiso');

      // Recargar mantiene la sesión: la cookie la guarda el servidor, no la app.
      await page.goto(perfil.inicio);
      await expect(page.getByTestId('usuario-sesion')).toBeVisible();

      await page.getByTestId('cerrar-sesion').click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('status')).toHaveText('Cerraste la sesión.');
      await page.goto(perfil.inicio);
      await expect(page).toHaveURL(/\/login\?volver=/);
    });
  }

  test('si el servidor anula la sesión, la siguiente acción vuelve al ingreso con aviso', async ({ page, context }) => {
    test.skip(!CONTRASENA, 'Define MEDISLOT_DEMO_PASSWORD para ingresar con los perfiles de prueba.');
    await page.goto('/login');
    await ingresar(page, 'secretaria.demo', CONTRASENA!);
    await expect(page).toHaveURL(/\/agenda$/);
    await context.clearCookies();
    // La agenda se actualiza sola: esa consulta puede recibir el 401 antes que el clic. Cualquiera de las dos sirve.
    await page.getByRole('link', { name: 'Cupos liberados' }).click({ timeout: 5_000 }).catch(() => undefined);
    await expect(page).toHaveURL(/\/login\?volver=%2F(cupos|agenda)$/);
    await expect(page.getByRole('status')).toHaveText('Tu sesión terminó. Vuelve a ingresar.');
  });
});
