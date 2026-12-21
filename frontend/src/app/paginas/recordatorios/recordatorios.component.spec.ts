import type { Recordatorio } from '../../api/modelos';
import { montarPagina, problema } from '../pagina.prueba';
import { RecordatoriosComponent } from './recordatorios.component';

const recordatorio = (cambios: Partial<Recordatorio> = {}): Recordatorio => ({
  citaId: 'CIT-0087', pacienteId: 'PAC-212', inicio: '2026-12-17T11:00:00-03:00',
  riesgoInasistencia: { riesgo: true, conteo: 2, fechas: ['2026-10-09', '2026-10-28'] },
  estado: 'pendiente', resultado: null, registradoEn: null, ...cambios,
});

describe('RecordatoriosComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<RecordatoriosComponent>>>;
  const lista = async (datos: Recordatorio[]) => {
    const pedido = p.servidor.expectOne((r) => r.url === '/api/recordatorios');
    pedido.flush(datos);
    await p.asentar();
    return pedido.request.params;
  };
  const url = '/api/recordatorios/CIT-0087';

  it('muestra paciente, hora, conteo y fechas de inasistencia', async () => {
    p = await montarPagina(RecordatoriosComponent);
    const params = await lista([recordatorio()]);
    expect(params.get('fecha')).toBe('2026-12-17');
    const texto = p.raiz.querySelector('[data-cita=CIT-0087]')!.textContent;
    for (const t of ['PAC-212', '11:00', '2 inasistencias', '09-10-2026', '28-10-2026', 'Pendiente']) expect(texto).toContain(t);
  });

  it('registra el resultado y muestra lo que responde el servidor', async () => {
    p = await montarPagina(RecordatoriosComponent);
    await lista([recordatorio(), recordatorio({ citaId: 'CIT-0100' })]);
    p.boton('Contestó')!.click();
    const enviada = p.servidor.expectOne(url);
    expect(enviada.request.body).toEqual({ resultado: 'contesto' });
    expect(enviada.request.headers.get('X-Usuario-Id')).toBe('U1');
    enviada.flush(recordatorio({ estado: 'realizado', resultado: 'contesto', registradoEn: '2026-12-17T09:00:00-03:00' }));
    await p.asentar();
    const fila = p.raiz.querySelector('[data-cita=CIT-0087]')!;
    expect(fila.textContent).toContain('Contestó');
    expect(fila.textContent).toContain('17-12-2026 09:00');
    expect(fila.textContent).not.toContain('Registrado por');
    expect(fila.querySelector('button')).toBeNull();
  });

  it('muestra quién registró el resultado según el servidor (BE-20)', async () => {
    p = await montarPagina(RecordatoriosComponent);
    await lista([recordatorio({ estado: 'realizado', resultado: 'contesto', registradoEn: '2026-12-17T09:00:00-03:00',
      actor: { usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas', rol: 'secretaria' } })]);
    expect(p.raiz.querySelector('[data-cita=CIT-0087]')!.textContent!.replace(/\s+/g, ' '))
      .toContain('Registrado 17-12-2026 09:00 por Daniela Montes Rojas (Secretaría)');
  });

  it('reintenta con la misma clave si falla la conexión', async () => {
    p = await montarPagina(RecordatoriosComponent);
    await lista([recordatorio()]);
    p.boton('No contestó')!.click();
    const primera = p.servidor.expectOne(url);
    primera.error(new ProgressEvent('error'));
    await p.asentar();
    p.boton('Reintentar')!.click();
    const segunda = p.servidor.expectOne(url);
    expect(segunda.request.body).toEqual({ resultado: 'no_contesto' });
    expect(segunda.request.headers.get('Idempotency-Key')).toBe(primera.request.headers.get('Idempotency-Key'));
  });

  it('ante un conflicto explica el motivo y vuelve a pedir la lista', async () => {
    p = await montarPagina(RecordatoriosComponent);
    await lista([recordatorio()]);
    p.boton('Contestó')!.click();
    p.servidor.expectOne(url).flush(...problema('Ya se registró un recordatorio.', 409));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Ya se registró un recordatorio.');
    expect(p.boton('Reintentar')).toBeUndefined();
    await lista([recordatorio({ estado: 'realizado', resultado: 'contesto' })]);
  });

  it('explica el día sin recordatorios', async () => {
    p = await montarPagina(RecordatoriosComponent);
    await lista([]);
    expect(p.raiz.textContent).toContain('No hay citas por recordar');
  });
});
