import type { ListaEspera, PacienteEnEspera } from '../../api/modelos';
import { montarPagina, problema } from '../pagina.prueba';
import { EsperaComponent } from './espera.component';

const paciente = (id: string, cambios: Partial<PacienteEnEspera> = {}): PacienteEnEspera => ({
  pacienteId: id, prioridad: 'Baja', fechaIngreso: '2026-11-16', centroId: 'CEN-01',
  especialidad: { codigo: '53', valor: 'Traumatología', alias: 'Traumatología' }, ...cambios,
});
const cardio = { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' };

describe('EsperaComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<EsperaComponent>>>;
  const responder = async (pacientes: PacienteEnEspera[]) => {
    const pedido = p.servidor.expectOne((r) => r.url === '/api/lista-espera');
    pedido.flush({ centroId: 'CEN-01', pacientes } satisfies ListaEspera);
    await p.asentar();
    return pedido.request.params;
  };
  const filas = () => Array.from(p.raiz.querySelectorAll<HTMLElement>('tbody tr'));

  it('muestra a cada paciente con prioridad y días de espera según el reloj del servidor', async () => {
    p = await montarPagina(EsperaComponent);
    expect((await responder([paciente('PAC-048')])).get('centroId')).toBe('CEN-01');
    const texto = filas()[0].textContent!;
    for (const t of ['PAC-048', 'Traumatología', 'Baja', '16-11-2026', '31 días']) expect(texto).toContain(t);
  });

  it('respeta el orden del servidor: el frontend no prioriza', async () => {
    p = await montarPagina(EsperaComponent);
    await responder([paciente('PAC-001'), paciente('PAC-002', { prioridad: 'Alta' })]);
    expect(filas().map((f) => f.querySelector('th')!.textContent!.trim())).toEqual(['PAC-001', 'PAC-002']);
    expect(p.raiz.textContent).toContain('El riesgo de inasistencia no cambia este orden');
  });

  it('filtra por especialidad y resume cuántos esperan en cada una', async () => {
    p = await montarPagina(EsperaComponent);
    await responder([paciente('PAC-001'), paciente('PAC-002', { especialidad: cardio }), paciente('PAC-003')]);
    expect(p.raiz.querySelector('[data-especialidad="53"]')?.textContent).toContain('2');
    const filtro = p.raiz.querySelector<HTMLSelectElement>('#filtro-espera')!;
    filtro.value = '3';
    filtro.dispatchEvent(new Event('change'));
    await p.asentar();
    expect(filas().map((f) => f.querySelector('th')!.textContent!.trim())).toEqual(['PAC-002']);
  });

  it('si el servidor aún no publica la lista lo dice y no inventa pacientes', async () => {
    p = await montarPagina(EsperaComponent);
    p.servidor.expectOne((r) => r.url === '/api/lista-espera').flush(...problema('No existe', 404));
    await p.asentar();
    expect(p.raiz.querySelector('[role=status]')?.textContent).toContain('El servidor todavía no publica la lista de espera');
    expect(filas().length).toBe(0);
  });

  it('muestra otros errores con reintento', async () => {
    p = await montarPagina(EsperaComponent);
    p.servidor.expectOne((r) => r.url === '/api/lista-espera').error(new ProgressEvent('error'));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Sin conexión');
  });
});
