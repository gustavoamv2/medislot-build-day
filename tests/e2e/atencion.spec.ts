import { type Api, expect, test } from './apoyo';

/**
 * FE-09: registro y cierre de la atención contra el API clínico. Depende de BE-11
 * (GET/POST /api/citas/{id}/atencion, contrato v1.2.0). Solo se omite contra un servidor sin modo
 * clínico; un servidor clínico sin el endpoint hace fallar la prueba. Nunca se simula el resultado.
 * Todo el texto escrito es ficticio.
 */
const FECHA = '2026-12-16';
const CITA = 'CIT-0050'; // confirmada, de medico.demo, en los datos de demostración

async function exigirBe11(api: Api): Promise<void> {
  const r = await api.http.get(`/api/citas/${CITA}/atencion`);
  test.skip(!api.clinico, 'El servidor no tiene modo clínico: BE-11 no aplica.');
  expect(r.status()).toBe(200);
}

test('el médico registra la atención de una cita en Llegó y queda en su agenda y en la ficha', async ({ page, api }) => {
  expect((await api.mover(CITA, FECHA, 'llego')).ok()).toBe(true);
  await api.cambiarA('medico.demo');
  await exigirBe11(api);

  await page.goto('/mi-agenda');
  await page.locator(`a[href^="/mi-agenda/citas/${CITA}/atencion"]`, { hasText: 'Registrar atención' }).click();
  await expect(page.getByRole('heading', { name: 'Registrar atención', level: 1 })).toBeVisible();
  await expect(page.getByText(`Cita ${CITA}`)).toBeVisible();
  await expect(page.getByTestId('identificacion').locator('dt')).toHaveText([
    'Paciente', 'Código PAC', 'Médico tratante', 'Especialidad', 'Centro médico', 'Fecha de atención', 'Estado de la cita',
  ]);
  await expect(page.getByTestId('identificacion')).not.toContainText('No disponible');

  await page.getByRole('button', { name: 'Guardar y finalizar atención' }).click();
  await expect(page.getByRole('alert')).toContainText('Completa motivo de consulta');

  await page.getByLabel('Motivo de consulta').fill('Control ficticio de prueba automatizada');
  await page.getByLabel('Hallazgos').fill('Hallazgos inventados para la demostración');
  await page.getByLabel('Resultado de la visita').fill('Resultado ficticio: control en tres meses');
  await page.getByRole('button', { name: 'Guardar y finalizar atención' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Guardar y finalizar' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Atención registrada' })).toBeVisible();
  await expect(page.getByTestId('nota-atencion')).toContainText('Control ficticio de prueba automatizada');
  await expect(page.getByRole('textbox')).toHaveCount(0);

  // Persistencia: la nota y el estado vienen del servidor, también después de recargar.
  await page.reload();
  await expect(page.getByTestId('nota-atencion')).toContainText('Hallazgos inventados para la demostración');
  await expect(page.getByTestId('identificacion')).toContainText('Atendida');
  await expect(page.getByRole('textbox')).toHaveCount(0);

  await page.getByRole('link', { name: 'Volver a mi agenda' }).click();
  await expect(page.locator(`a[href^="/mi-agenda/citas/${CITA}/atencion"]`)).toHaveText('Ver atención');

  await page.goto(`/mi-agenda/citas/${CITA}/atencion`);
  await page.getByRole('link', { name: 'Abrir ficha clínica' }).click();
  await page.getByRole('tab', { name: 'Atenciones clínicas (simuladas)' }).click();
  await expect(page.getByTestId('visitas-registradas')).toContainText('Control ficticio de prueba automatizada');
  await page.reload();
  await page.getByRole('tab', { name: 'Atenciones clínicas (simuladas)' }).click();
  await expect(page.getByTestId('visitas-registradas')).toContainText('Control ficticio de prueba automatizada');

  // Una segunda nota para la misma cita no se acepta.
  const r = await api.http.post(`/api/citas/${CITA}/atencion`, {
    headers: { 'X-MediSlot-CSRF': '1', 'Idempotency-Key': crypto.randomUUID() },
    data: { version: 3, motivo: 'Otra', hallazgos: 'Otra', resultado: 'Otra', observaciones: null },
  });
  expect(r.status()).toBe(409);
});

test('una cita atendida importada no inventa una nota', async ({ page, api }) => {
  await api.cambiarA('medico.demo');
  await exigirBe11(api);
  await page.goto('/mi-agenda/citas/CIT-0001/atencion');
  await expect(page.getByText('Esta cita se cerró sin una nota registrada en MediSlot.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('el servidor solo deja leer la atención al médico de la cita', async ({ api }) => {
  await api.cambiarA('medico.demo');
  await exigirBe11(api);
  await api.cambiarA('secretaria.demo');
  expect((await api.http.get(`/api/citas/${CITA}/atencion`)).status()).toBe(403);
  await api.cambiarA('jefatura.demo');
  expect((await api.http.get(`/api/citas/${CITA}/atencion`)).status()).toBe(403);
});
