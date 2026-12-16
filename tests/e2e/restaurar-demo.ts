import { type FullConfig, request } from '@playwright/test';

/** Deja la demo en sus datos originales, pase lo que pase con las pruebas. */
export default async function restaurar(config: FullConfig): Promise<void> {
  const api = await request.newContext({ baseURL: config.metadata['api'] as string });
  const r = await api.post('/api/demo/reiniciar', {
    headers: { 'X-Usuario-Id': 'SEC-DEMO-01', 'Idempotency-Key': crypto.randomUUID() },
  });
  if (!r.ok()) throw new Error(`No se pudo reiniciar la demo: ${r.status()}`);
  await api.dispose();
}
