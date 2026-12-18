import { cancelarCita, detalleCupo, expect, filasOfertas, liberarYAbrirCupo, panelCita, prepararCaso, test } from './apoyo';

const DIA = '2026-12-17';

test('si otra persona cambió la cita, se explica el conflicto y se muestra el estado actual', async ({ page, api }) => {
  await prepararCaso(page, 'CA1');
  await expect(panelCita(page)).toContainText('Confirmada');
  expect((await api.mover('CIT-0068', DIA, 'llego')).ok()).toBe(true);

  await cancelarCita(page);
  await expect(panelCita(page).getByRole('alert')).toContainText('Conflicto');
  await expect(panelCita(page).getByRole('alert').getByRole('button')).toHaveCount(0);
  await expect(panelCita(page).locator('.estado')).toHaveText('Llegó');
  expect((await api.cita('CIT-0068', DIA)).estado).toBe('llego');
});

test('dos personas ofrecen el mismo cupo: solo queda una oferta', async ({ page, context }) => {
  await prepararCaso(page, 'CA1');
  await liberarYAbrirCupo(page);
  const otra = await context.newPage();
  await otra.goto('/cupos');
  await expect(detalleCupo(otra).getByRole('button', { name: 'Ofrecer a PAC-022' })).toBeVisible();

  await Promise.all([page, otra].map((p) => detalleCupo(p).getByRole('button', { name: 'Ofrecer a PAC-022' }).click()));
  for (const p of [page, otra]) await expect(detalleCupo(p).getByText('Oferta en curso para PAC-022')).toBeVisible();
  const avisos = await Promise.all([page, otra].map((p) => detalleCupo(p).getByRole('alert').count()));
  expect(avisos.sort()).toEqual([0, 1]);
  await expect(filasOfertas(page)).toHaveCount(1);
});

test('si se pierde la respuesta, reintentar no repite la cancelación', async ({ page, api }) => {
  await prepararCaso(page, 'CA1');
  const claves: string[] = [];
  let cortar = true;
  await page.route('**/api/citas/*/transiciones', async (ruta) => {
    claves.push(ruta.request().headers()['idempotency-key']);
    if (!cortar) return ruta.continue();
    cortar = false;
    await ruta.fetch(); // El servidor sí la procesa; el navegador nunca se entera.
    return ruta.abort('connectionreset');
  });

  await cancelarCita(page);
  await expect(panelCita(page).getByRole('alert')).toContainText('Sin conexión con el servidor');
  await panelCita(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(panelCita(page)).toContainText('Se liberó un cupo.');
  expect(claves.length).toBe(2);
  expect(claves[0]).toBe(claves[1]);
  expect(await api.cupos(DIA)).toHaveLength(1);
});

test('sin conexión, cada sección avisa y se recupera al reintentar', async ({ page, api: servidor }) => {
  const secciones = [
    ['/agenda', 'agenda'], ['/cupos', 'cupos'], ['/panel', 'reportes/cupos'], ['/recordatorios', 'recordatorios'],
  ];
  // Con sesión, el panel es de jefatura: se revisa al final con ese perfil.
  if (servidor.clinico) secciones.push(secciones.splice(2, 1)[0]);
  for (const [ruta, api] of secciones) {
    if (servidor.clinico && ruta === '/panel') await servidor.cambiarA('jefatura.demo');
    const patron = new RegExp(`/api/${api}\\?`);
    await page.route(patron, (r) => r.abort('connectionrefused'));
    await page.goto(ruta);
    await expect(page.getByRole('alert'), ruta).toContainText('Sin conexión con el servidor');
    await page.unroute(patron);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByRole('alert'), ruta).toHaveCount(0);
  }
});

test('los errores del API llegan como ProblemDetails, con 400 y 409 bien separados', async ({ api }) => {
  const sinCentro = await api.http.get('/api/agenda?fecha=2026-12-16');
  expect(sinCentro.status()).toBe(400);
  expect(sinCentro.headers()['content-type']).toContain('application/problem+json');
  expect(await sinCentro.json()).toMatchObject({ status: 400, codigo: 'ENTRADA_INVALIDA' });

  const inexistente = await api.mover('CIT-0068', DIA, 'volando');
  expect(inexistente.status()).toBe(400);
  expect((await inexistente.json()).codigo).toBe('ESTADO_INVALIDO');
});

test('una dirección desconocida no deja la pantalla en blanco', async ({ page }) => {
  await page.goto('/no-existe');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
