import type { Reportes } from '../../api/modelos';
import { ofertaDePrueba } from '../cupos/cupo.prueba';
import { montarPagina, problema } from '../pagina.prueba';
import { PanelComponent } from './panel.component';

const cardiologia = { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' };
const dermatologia = { codigo: '12', valor: 'Dermatología', alias: 'Dermatología' };
const reporte: Reportes = {
  liberados: 4, recuperados: 3, tasaRecuperacion: 75, horasRecuperadas: 1.5, tiempoPromedioRecuperacionMin: 12.4,
  ofertasPromedioPorRecuperacion: 1.6667, cancelacionesTardias: 2, inasistencias: 5, cuposVencidos: 1,
  recuperacionPorEspecialidad: [
    { especialidad: cardiologia, liberados: 4, recuperados: 3, tasaRecuperacion: 75 },
    { especialidad: dermatologia, liberados: 0, recuperados: 0, tasaRecuperacion: null },
  ],
  citasPorEstado: { agendada: 26, confirmada: 0, llego: 0, atendida: 3, cancelada: 2, no_asistio: 5 },
};

describe('PanelComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<PanelComponent>>>;

  const responder = async (datos: Reportes, ofertas = [ofertaDePrueba()]) => {
    const pedido = p.servidor.expectOne((r) => r.url === '/api/reportes/cupos');
    pedido.flush(datos);
    p.servidor.expectOne((r) => r.url === '/api/ofertas').flush(ofertas);
    await p.asentar();
    return pedido.request.params;
  };
  const dato = (nombre: string) => p.raiz.querySelector(`[data-indicador=${nombre}]`)?.textContent?.trim();
  const cambiar = async (id: string, valor: string) => {
    const control = p.raiz.querySelector<HTMLInputElement>(`#${id}`)!;
    control.value = valor;
    control.dispatchEvent(new Event('change'));
    await p.asentar();
  };

  it('pide la semana que parte hoy y muestra los indicadores del servidor', async () => {
    p = await montarPagina(PanelComponent);
    const params = await responder(reporte);
    expect(params.get('desde')).toBe('2026-12-17');
    expect(params.get('hasta')).toBe('2026-12-23');
    expect(params.get('centroId')).toBe('CEN-01');
    expect(dato('liberados')).toBe('4');
    expect(dato('recuperados')).toBe('3');
    expect(dato('tasa')).toBe('75 %');
    expect(dato('horas')).toBe('1,5 h');
    expect(dato('tiempo')).toBe('12 min');
    expect(dato('ofertas')).toBe('1,7');
    expect(dato('tardias')).toBe('2');
    expect(dato('vencidos')).toBe('1');
  });

  it('muestra las citas por estado del reporte, sin consultar la agenda', async () => {
    p = await montarPagina(PanelComponent);
    await responder(reporte);
    p.servidor.expectNone((r) => r.url === '/api/agenda');
    expect(p.raiz.querySelector('[data-estado=atendida] .valor')?.textContent?.trim()).toBe('3');
    expect(p.raiz.querySelector('[data-estado=agendada] .valor')?.textContent?.trim()).toBe('26');
  });

  it('escribe "Sin datos" cuando no hay base para calcular', async () => {
    p = await montarPagina(PanelComponent);
    await responder({
      ...reporte, liberados: 0, recuperados: 0, tasaRecuperacion: null, tiempoPromedioRecuperacionMin: null,
      ofertasPromedioPorRecuperacion: null,
    }, []);
    for (const i of ['tasa', 'tiempo', 'ofertas']) expect(dato(i)).toBe('Sin datos');
    expect(p.raiz.textContent).toContain('No hay ofertas');
  });

  it('muestra la recuperación por especialidad y el historial', async () => {
    p = await montarPagina(PanelComponent);
    await responder(reporte);
    const filas = Array.from(p.raiz.querySelectorAll('.especialidades tbody tr')).map((f) => f.textContent);
    expect(filas[0]).toContain('75 %');
    expect(filas[1]).toContain('Sin datos');
    expect(p.raiz.querySelector('app-tabla-ofertas')?.textContent).toContain('CUPO-1');
  });

  it('no consulta un período invertido, y acepta uno largo', async () => {
    p = await montarPagina(PanelComponent);
    await responder(reporte);
    await cambiar('hasta', '2026-12-10');
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('antes de la final');
    p.servidor.expectNone((r) => r.url === '/api/reportes/cupos');
    await cambiar('hasta', '2027-03-01');
    expect((await responder(reporte)).get('hasta')).toBe('2027-03-01');
  });

  it('muestra el error del servidor', async () => {
    p = await montarPagina(PanelComponent);
    p.servidor.expectOne((r) => r.url === '/api/reportes/cupos').flush(...problema('Centro inexistente.', 404));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Centro inexistente.');
  });
});
