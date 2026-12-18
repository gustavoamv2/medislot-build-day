import { type FullConfig, request } from '@playwright/test';

/** Deja la demo en sus datos originales, pase lo que pase con las pruebas. */
export default async function restaurar(config: FullConfig): Promise<void> {
  const api = await request.newContext({ baseURL: config.metadata['api'] as string });
  const clinico = (await api.get('/api/auth/me')).status() !== 404;
  if (clinico) {
    const clave = process.env['MEDISLOT_DEMO_PASSWORD'];
    if (!clave) return api.dispose(); // Sin clave las pruebas se omitieron: no hubo cambios que deshacer.
    const ingreso = await api.post('/api/auth/login', {
      data: { usuario: 'secretaria.demo', contrasena: clave }, headers: { 'X-MediSlot-CSRF': '1' },
    });
    if (!ingreso.ok()) throw new Error(`No se pudo ingresar para reiniciar la demo: ${ingreso.status()}`);
  }
  const identidad: Record<string, string> = clinico ? { 'X-MediSlot-CSRF': '1' } : { 'X-Usuario-Id': 'SEC-DEMO-01' };
  const r = await api.post('/api/demo/reiniciar', {
    headers: { ...identidad, 'Idempotency-Key': crypto.randomUUID() },
  });
  if (!r.ok()) throw new Error(`No se pudo reiniciar la demo: ${r.status()}`);
  await api.dispose();
}
