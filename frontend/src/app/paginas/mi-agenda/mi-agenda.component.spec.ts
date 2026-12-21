import type { Agenda, Cita } from '../../api/modelos';
import { citaDePrueba } from '../agenda/cita.prueba';
import { montarPagina } from '../pagina.prueba';
import { MiAgendaComponent } from './mi-agenda.component';

const cita = (id: string, inicio: string, cambios: Partial<Cita> = {}): Cita => citaDePrueba({
  id, inicio, fin: inicio.replace(/T(\d\d):00/, 'T$1:30'), pacienteId: `PAC-${id.slice(-3)}`, accionesPermitidas: [],
  paciente: {
    pacienteId: `PAC-${id.slice(-3)}`, nombres: 'Camila', apellidoPaterno: 'Araya', apellidoMaterno: 'Bustos',
    nombreCompleto: `Paciente ${id.slice(-3)}`, edad: 40,
  },
  ...cambios,
});
const totales = { agendada: 0, confirmada: 0, llego: 0, atendida: 0, cancelada: 0, no_asistio: 0 };

describe('MiAgendaComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<MiAgendaComponent>>>;
  const responder = async (citas: Cita[]) => {
    const pedido = p.servidor.expectOne((r) => r.url === '/api/medicos/me/agenda');
    pedido.flush({ ahora: '2026-12-17T09:00:00-03:00', citas, totales } satisfies Agenda);
    await p.asentar();
    return pedido.request.params;
  };
  const filas = () => Array.from(p.raiz.querySelectorAll<HTMLElement>('[data-testid=cita-medico]'));

  it('pide solo la agenda del médico de la sesión y la ordena por hora', async () => {
    p = await montarPagina(MiAgendaComponent);
    const params = await responder([
      cita('CIT-002', '2026-12-17T10:00:00-03:00'),
      cita('CIT-001', '2026-12-17T09:00:00-03:00', { estado: 'llego' }),
    ]);
    expect(params.get('fecha')).toBe('2026-12-17');
    expect(params.get('centroId')).toBe('CEN-01');
    expect(filas().map((f) => f.querySelector('.hora')?.textContent?.trim())).toEqual(['09:00', '10:00']);
    const texto = filas()[0].textContent!.replace(/\s+/g, ' ');
    for (const t of ['Paciente 001', '40 años', 'PAC-001', 'Llegó', 'Psiquiatría Adulto']) expect(texto).toContain(t);
    expect(p.raiz.querySelectorAll('.acciones button, button.peligro').length).toBe(0);
  });

  it('ofrece la ficha solo para las citas con relación asistencial vigente', async () => {
    p = await montarPagina(MiAgendaComponent);
    await responder([
      cita('CIT-001', '2026-12-17T09:00:00-03:00'),
      cita('CIT-002', '2026-12-17T10:00:00-03:00', { estado: 'cancelada' }),
    ]);
    const ficha = (f: HTMLElement) => f.querySelector<HTMLAnchorElement>('a[data-testid=abrir-ficha]');
    expect(ficha(filas()[0])?.getAttribute('href')).toBe('/pacientes/PAC-001/ficha');
    expect(ficha(filas()[1])).toBeNull();
  });

  it('ofrece registrar la atención solo en Llegó y ver la atención de una cita atendida', async () => {
    p = await montarPagina(MiAgendaComponent);
    await responder([
      cita('CIT-001', '2026-12-17T09:00:00-03:00', { estado: 'llego' }),
      cita('CIT-002', '2026-12-17T10:00:00-03:00', { estado: 'atendida' }),
      cita('CIT-003', '2026-12-17T11:00:00-03:00', { estado: 'confirmada' }),
    ]);
    const enlace = (f: HTMLElement) => f.querySelector<HTMLAnchorElement>('a[data-testid=atencion]');
    const [llego, atendida, confirmada] = filas();
    expect(enlace(llego)?.textContent?.trim()).toBe('Registrar atención');
    expect(enlace(llego)?.getAttribute('href')).toBe('/mi-agenda/citas/CIT-001/atencion?fecha=2026-12-17');
    expect(enlace(atendida)?.textContent?.trim()).toBe('Ver atención');
    expect(enlace(confirmada)).toBeNull();
  });

  it('avanza de día con el reloj del servidor y avisa si no hay citas', async () => {
    p = await montarPagina(MiAgendaComponent);
    await responder([]);
    expect(p.raiz.textContent).toContain('No tienes citas este día.');
    p.boton('Día siguiente')!.click();
    await p.asentar();
    expect((await responder([])).get('fecha')).toBe('2026-12-18');
  });

  it('desde un aviso abre la fecha de la cita y la resalta (FE-15)', async () => {
    p = await montarPagina(MiAgendaComponent);
    p.fixture.componentRef.setInput('fecha', '2026-12-18');
    p.fixture.componentRef.setInput('cita', 'CIT-002');
    await p.asentar();
    const pedidos = p.servidor.match((r) => r.url === '/api/medicos/me/agenda');
    const ultimo = pedidos.at(-1)!;
    expect(ultimo.request.params.get('fecha')).toBe('2026-12-18');
    pedidos.slice(0, -1).filter((r) => !r.cancelled).forEach((r) => r.flush({ ahora: '2026-12-17T09:00:00-03:00', citas: [], totales } satisfies Agenda));
    ultimo.flush({ ahora: '2026-12-17T09:00:00-03:00', citas: [
      cita('CIT-001', '2026-12-18T09:00:00-03:00'), cita('CIT-002', '2026-12-18T10:00:00-03:00'),
    ], totales } satisfies Agenda);
    await p.asentar();
    const [otra, elegida] = filas();
    expect(elegida.getAttribute('aria-current')).toBe('true');
    expect(elegida.classList).toContain('destacada');
    expect(otra.getAttribute('aria-current')).toBeNull();
    expect(document.activeElement).toBe(elegida);
  });

  it('muestra la campana de notificaciones del médico', async () => {
    p = await montarPagina(MiAgendaComponent);
    await responder([]);
    expect(p.raiz.querySelector('app-notificaciones button[aria-controls=panel-notificaciones]')).toBeTruthy();
  });

  it('va a una fecha elegida y Hoy vuelve al día del reloj del servidor (FE-13)', async () => {
    p = await montarPagina(MiAgendaComponent);
    const hoy = (await responder([])).get('fecha')!;
    const campo = p.raiz.querySelector<HTMLInputElement>('input[type=date]')!;
    expect(p.raiz.querySelector(`label[for="${campo.id}"]`)?.textContent?.trim()).toBe('Ir a una fecha');
    campo.value = '2027-01-05';
    campo.dispatchEvent(new Event('change'));
    await p.asentar();
    expect((await responder([])).get('fecha')).toBe('2027-01-05');
    p.boton('Hoy')!.click();
    await p.asentar();
    expect((await responder([])).get('fecha')).toBe(hoy);
    expect(p.boton('Día anterior')).toBeTruthy();
  });
});
