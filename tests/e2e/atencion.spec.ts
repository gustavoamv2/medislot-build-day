import { type Api, expect, test } from './apoyo';

/**
 * FE-09: registro y cierre de la atención contra el API clínico. Depende de BE-11
 * (GET/POST /api/citas/{id}/atencion), propuesto después del contrato v1.1.0: si el servidor
 * aún no lo publica, las pruebas se omiten y lo dicen; nunca se simula el resultado.
 * Todo el texto escrito es ficticio.
 */
const FECHA = '2026-12-16';
const CITA = 'CIT-0050'; // confirmada, de medico.demo, en los datos de demostración

async function exigirBe11(api: Api): Promise<void> {
  const r = await api.http.get(`/api/citas/${CITA}/atencion`);
  test.skip(!api.clinico || r.status() === 404 || (r.status() === 403 && (await r.json()).codigo === 'ACCESO_DENEGADO'),
    `El servidor no publica BE-11 (GET /api/citas/{id}/atencion respondió ${r.status()}).`);
  expect(r.status()).toBe(200);
}

test('el médico registra la atención de una cita en Llegó y queda en su agenda y en la ficha', async ({ page, api }) => {
  expect((await api.mover(CITA, FECHA, 'llego')).ok()).toBe(true);
  await api.cambiarA('medico.demo');
  await exigirBe11(api);

  await page.goto('/mi-agenda');
  await page.locator(`a[href="/mi-agenda/citas/${CITA}/atencion"]`, { hasText: 'Registrar atención' }).click();
  await expect(page.getByRole('heading', { name: 'Registrar atención', level: 1 })).toBeVisible();
  await expect(page.getByTestId('identificacion')).toContainText(CITA);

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

  await page.getByRole('link', { name: 'Volver a mi agenda' }).click();
  await expect(page.locator(`a[href="/mi-agenda/citas/${CITA}/atencion"]`)).toHaveText('Ver atención');

  await page.goto(`/mi-agenda/citas/${CITA}/atencion`);
  await page.getByRole('link', { name: 'Abrir ficha clínica' }).click();
  await page.getByRole('tab', { name: 'Atenciones clínicas (simuladas)' }).click();
  await expect(page.getByTestId('visitas-registradas')).toContainText('Control ficticio de prueba automatizada');
});

test('el servidor solo deja leer la atención al médico de la cita', async ({ api }) => {
  await api.cambiarA('medico.demo');
  await exigirBe11(api);
  await api.cambiarA('secretaria.demo');
  expect((await api.http.get(`/api/citas/${CITA}/atencion`)).status()).toBe(403);
  await api.cambiarA('jefatura.demo');
  expect((await api.http.get(`/api/citas/${CITA}/atencion`)).status()).toBe(403);
});
