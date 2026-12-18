import { type APIRequestContext, type APIResponse, type Page, test as base, expect } from '@playwright/test';

export { expect };

const CENTRO = 'CEN-01';
/** Contraseña de los perfiles de prueba del API clínico. Solo por variable de entorno, nunca en el código. */
const CLAVE = process.env['MEDISLOT_DEMO_PASSWORD'];

/** El servidor decide el modo: el legado (5083) no publica /api/auth; el clínico (5088) exige sesión. */
export async function esClinico(http: APIRequestContext): Promise<boolean> {
  return (await http.get('/api/auth/me')).status() !== 404;
}

/** Acceso directo al API real: solo para preparar, provocar conflictos y contrastar lo que muestra la pantalla. */
export class Api {
  constructor(readonly http: APIRequestContext, readonly clinico = false) {}

  /** Modo clínico: la cookie de sesión queda en el contexto del navegador, compartida con la página. */
  async ingresar(usuario: string): Promise<void> {
    const r = await this.http.post('/api/auth/login', {
      data: { usuario, contrasena: CLAVE }, headers: { 'X-MediSlot-CSRF': '1' },
    });
    expect(r.ok(), `ingreso de ${usuario}: ${r.status()}`).toBe(true);
  }

  async cambiarA(usuario: string): Promise<void> {
    await this.http.post('/api/auth/logout', { headers: { 'X-MediSlot-CSRF': '1' } });
    await this.ingresar(usuario);
  }

  async leer<T>(ruta: string, params: Record<string, string> = {}): Promise<T> {
    const r = await this.http.get(ruta, { params });
    expect(r.ok(), `${ruta} respondió ${r.status()}`).toBe(true);
    return (await r.json()) as T;
  }

  enviar(ruta: string, data?: object, clave: string = crypto.randomUUID()): Promise<APIResponse> {
    const identidad: Record<string, string> = this.clinico ? { 'X-MediSlot-CSRF': '1' } : { 'X-Usuario-Id': 'SEC-DEMO-02' };
    return this.http.post(ruta, { data, headers: { ...identidad, 'Idempotency-Key': clave } });
  }

  async cita(id: string, fecha: string): Promise<{ id: string; estado: string; version: number; cupoId: string | null }> {
    const { citas } = await this.leer<{ citas: Awaited<ReturnType<Api['cita']>>[] }>('/api/agenda', { fecha, centroId: CENTRO });
    const cita = citas.find((c) => c.id === id);
    if (!cita) throw new Error(`No está ${id} el ${fecha}`);
    return cita;
  }

  cupos(fecha: string): Promise<{ id: string; estadoGestion: string; citaOrigenId: string }[]> {
    return this.leer('/api/cupos', { fecha, centroId: CENTRO });
  }

  async mover(id: string, fecha: string, destino: string): Promise<APIResponse> {
    const { version } = await this.cita(id, fecha);
    return this.enviar(`/api/citas/${id}/transiciones`, { destino, version });
  }
}

/**
 * Cada prueba parte con los datos originales del servidor. En modo clínico entra como secretaria.demo
 * (perfil con permiso de escenarios demo) antes de reiniciar.
 */
export const test = base.extend<{ api: Api }>({
  api: [
    async ({ page }, use, info) => {
      const clinico = await esClinico(page.request);
      info.skip(clinico && !CLAVE, 'Define MEDISLOT_DEMO_PASSWORD para correr los criterios contra el API clínico.');
      const api = new Api(page.request, clinico);
      if (clinico) await api.ingresar('secretaria.demo');
      expect((await api.enviar('/api/demo/reiniciar')).ok()).toBe(true);
      await use(api);
    },
    { auto: true },
  ],
});

/** Prepara un caso desde la pantalla de escenarios y lo abre con la ruta que sugiere el servidor. */
export async function prepararCaso(page: Page, id: string): Promise<void> {
  await page.goto('/demo');
  await page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: `${id}:` }) })
    .getByRole('button', { name: 'Preparar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Preparar escenario' }).click();
  await page.getByRole('button', { name: 'Abrir el caso' }).click();
  await expect(page).toHaveURL(/\/agenda/);
}

export const panelCita = (page: Page) => page.getByRole('complementary');

/** El panel es de jefatura: en modo clínico se entra con ese perfil, como lo haría una persona. */
export async function abrirPanelJefatura(page: Page, api: Api): Promise<void> {
  if (!api.clinico) return page.getByRole('link', { name: 'Panel de jefatura' }).click();
  await api.cambiarA('jefatura.demo');
  await page.goto('/panel');
}
export const detalleCupo = (page: Page) => page.locator('app-detalle-cupo');

export async function cancelarCita(page: Page): Promise<void> {
  await panelCita(page).getByRole('button', { name: 'Cancelar cita' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar cita' }).click();
}

/** Cancela la cita abierta, verifica que se liberó el cupo y entra a su detalle. */
export async function liberarYAbrirCupo(page: Page): Promise<void> {
  await cancelarCita(page);
  await expect(panelCita(page)).toContainText('Se liberó un cupo.');
  await panelCita(page).getByRole('link', { name: 'Ver cupos liberados' }).click();
  await expect(detalleCupo(page).getByRole('heading', { name: 'Ofertas de este cupo' })).toBeVisible();
}

export const filasOfertas = (page: Page) => detalleCupo(page).getByRole('table').locator('tbody tr');

export async function ofrecer(page: Page, paciente: string): Promise<void> {
  await detalleCupo(page).getByRole('button', { name: `Ofrecer a ${paciente}` }).click();
}

export async function responder(page: Page, paciente: string, respuesta: string): Promise<void> {
  await expect(detalleCupo(page).getByText(`Oferta en curso para ${paciente}`)).toBeVisible();
  await detalleCupo(page).getByRole('button', { name: respuesta, exact: true }).click();
  const dialogo = page.getByRole('alertdialog');
  await expect(dialogo).toContainText(paciente);
  await dialogo.getByRole('button', { name: 'Registrar' }).click();
  await expect(dialogo).toBeHidden();
}
