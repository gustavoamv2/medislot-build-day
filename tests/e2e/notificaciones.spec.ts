import { type Page } from '@playwright/test';
import { type Api, expect, test } from './apoyo';

/**
 * FE-15 contra BE-18, sin mocks: los avisos nacen de cambios reales que hace secretaría y
 * el contador, la lista y la lectura son los del servidor.
 */
const FECHA = '2026-12-16';
const campana = (page: Page) => page.locator('button[aria-controls=panel-notificaciones]');
const panel = (page: Page) => page.locator('#panel-notificaciones');

const exigirBe18 = async (api: Api) => {
  test.skip(!api.clinico, 'Las notificaciones existen solo en modo clínico.');
  const r = await api.http.get('/api/notificaciones/resumen');
  test.skip(r.status() === 404, `El API no tiene BE-18 (respondió ${r.status()}).`);
};

test('el médico ve, lee y abre los avisos que generan los cambios de secretaría', async ({ page, api }) => {
  // Secretaría: una llegada (cita_actualizada) y una cancelación (cita_cancelada) de PROF-01.
  expect((await api.mover('CIT-0050', FECHA, 'llego')).ok()).toBe(true);
  expect((await api.mover('CIT-0049', FECHA, 'cancelada')).ok()).toBe(true);
  await api.cambiarA('medico.demo');
  await exigirBe18(api);
  const antes = await api.leer<{ total: number; noLeidas: number }>('/api/notificaciones/resumen');
  expect(antes.noLeidas).toBeGreaterThanOrEqual(2);

  await page.goto('/mi-agenda');
  await expect(campana(page)).toHaveAccessibleName(`Notificaciones (${antes.noLeidas} sin leer)`);
  await campana(page).click();
  await expect(campana(page)).toHaveAttribute('aria-expanded', 'true');
  const cancelada = panel(page).locator('li').filter({ hasText: 'Cita cancelada' }).filter({ hasText: 'PAC-052' });
  const actualizada = panel(page).locator('li').filter({ hasText: 'Cita actualizada' }).filter({ hasText: 'PAC-124' });
  await expect(cancelada).toContainText('16-12-2026 14:00');
  await expect(cancelada).toContainText('Sin leer');
  await expect(actualizada).toContainText('Llegó');

  // Marcar leída: el contador baja con el resumen del servidor.
  await actualizada.getByRole('button', { name: /Marcar como leída/ }).click();
  await expect(actualizada).toContainText('Leída');
  await expect(campana(page)).toHaveAccessibleName(`Notificaciones (${antes.noLeidas - 1} sin leer)`);
  const { notificaciones } = await api.leer<{ notificaciones: { citaId: string; leida: boolean; leidaEn: string | null }[] }>(
    '/api/notificaciones', { tamanoPagina: '100' });
  const leida = notificaciones.find((n) => n.citaId === 'CIT-0050' && n.leida);
  expect(leida?.leidaEn).toBeTruthy();

  // Persiste al recargar y el filtro «No leídas» lo pide al servidor.
  await page.reload();
  await expect(campana(page)).toHaveAccessibleName(`Notificaciones (${antes.noLeidas - 1} sin leer)`);
  await campana(page).click();
  await page.getByLabel('No leídas').check();
  await expect(panel(page).locator('li').filter({ hasText: 'PAC-124' }).filter({ hasText: 'Cita actualizada' })).toHaveCount(0);

  // Abrir la cita: va al día de la cita, la resalta y la da por leída.
  await panel(page).locator('li').filter({ hasText: 'PAC-052' }).getByRole('link', { name: /Ver cita/ }).click();
  await expect(page).toHaveURL(/\/mi-agenda\?fecha=2026-12-16&cita=CIT-0049/);
  await expect(page.locator('[data-cita="CIT-0049"]')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('[data-cita="CIT-0049"]')).toBeFocused();
  await expect(campana(page)).toHaveAccessibleName(`Notificaciones (${antes.noLeidas - 2 === 0 ? 'ninguna' : antes.noLeidas - 2} sin leer)`);
});

test('cada médico ve solo sus avisos; secretaría no tiene acceso', async ({ api }) => {
  expect((await api.mover('CIT-0050', FECHA, 'llego')).ok()).toBe(true);
  expect((await api.http.get('/api/notificaciones/resumen')).status()).toBe(403);
  await api.cambiarA('medico.demo');
  await exigirBe18(api);
  const propios = await api.leer<{ notificaciones: { id: string; profesionalId: string }[] }>('/api/notificaciones');
  expect(propios.notificaciones.length).toBeGreaterThan(0);
  expect(propios.notificaciones.every((n) => n.profesionalId === 'PROF-01')).toBe(true);

  await api.cambiarA('medico.prof-02.demo');
  const ajenos = await api.leer<{ notificaciones: { profesionalId: string }[] }>('/api/notificaciones');
  expect(ajenos.notificaciones.every((n) => n.profesionalId === 'PROF-02')).toBe(true);
  const r = await api.http.patch(`/api/notificaciones/${propios.notificaciones[0].id}/leer`, { headers: { 'X-MediSlot-CSRF': '1' } });
  expect(r.status()).toBe(404);
});
