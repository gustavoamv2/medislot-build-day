import { TestBed } from '@angular/core/testing';
import type { BusquedaPacientes, ResultadoBusqueda } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { SESION_SECRETARIA } from '../../core/auth.service.spec';
import { montarPagina, problema } from '../pagina.prueba';
import { BuscarPacientesComponent, ESPERA_BUSQUEDA_MS } from './buscar.component';

const FILA: ResultadoBusqueda = {
  citaId: 'CIT-0001', pacienteId: 'PAC-191', nombreCompleto: 'Camila Araya Bustos', inicio: '2026-12-16T09:00:00-03:00',
  profesional: { id: 'PROF-01', nombreCompleto: 'Andrea Solís Becerra' },
  especialidad: { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' },
  centro: { id: 'CEN-01', nombre: 'Centro ficticio 1' }, estado: 'atendida',
};
const respuesta = (cambios: Partial<BusquedaPacientes> = {}): BusquedaPacientes =>
  ({ q: 'pac-19', pagina: 1, tamano: 20, total: 1, resultados: [FILA], ...cambios });
const esperar = () => new Promise((r) => setTimeout(r, ESPERA_BUSQUEDA_MS + 50));

describe('BuscarPacientesComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<BuscarPacientesComponent>>>;
  const abrir = async (rol: 'secretaria' | 'medico' = 'secretaria') => {
    p = await montarPagina(BuscarPacientesComponent);
    TestBed.inject(AuthService).adoptar(rol === 'medico'
      ? { ...SESION_SECRETARIA, rol: 'medico', profesionalId: 'PROF-01' } : SESION_SECRETARIA);
    await p.asentar();
  };
  const escribir = async (texto: string) => {
    const campo = p.raiz.querySelector<HTMLInputElement>('input[type=search]')!;
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    await p.asentar();
  };
  const pedido = () => p.servidor.expectOne((r) => r.url === '/api/pacientes/busqueda');

  it('tiene un campo rotulado y no busca con menos de 2 caracteres', async () => {
    await abrir();
    expect(p.raiz.querySelector('label[for=buscar-paciente]')?.textContent).toContain('Código PAC, nombre o apellido');
    await escribir('p');
    await esperar();
    p.servidor.expectNone('/api/pacientes/busqueda');
    expect(p.raiz.textContent).toContain('Escribe al menos 2 caracteres');
  });

  it('espera a que termines de escribir y busca una sola vez', async () => {
    await abrir();
    await escribir('pac-1');
    await escribir('pac-19');
    p.servidor.expectNone('/api/pacientes/busqueda');
    await esperar();
    await p.asentar();
    const r = pedido();
    expect(r.request.params.get('q')).toBe('pac-19');
    expect(r.request.params.get('pagina')).toBe('1');
    expect(p.raiz.querySelector('[role=status]')?.textContent).toContain('Buscando');
    r.flush(respuesta());
    await p.asentar();
    const fila = p.raiz.querySelector('tbody tr')!.textContent!.replace(/\s+/g, ' ');
    for (const t of ['PAC-191', 'Camila Araya Bustos', '16-12-2026 09:00', 'Andrea Solís Becerra', 'Cardiología', 'Centro ficticio 1', 'Atendida']) {
      expect(fila).toContain(t);
    }
    expect(p.raiz.querySelectorAll('thead th').length).toBe(8);
  });

  it('la secretaría abre la cita en la agenda de su fecha', async () => {
    await abrir();
    await escribir('pac-19');
    await esperar();
    await p.asentar();
    pedido().flush(respuesta());
    await p.asentar();
    expect(p.raiz.querySelector('tbody a[data-testid=abrir-cita]')?.getAttribute('href'))
      .toBe('/agenda?fecha=2026-12-16&centro=CEN-01&cita=CIT-0001');
  });

  it('el médico abre el detalle de su cita', async () => {
    await abrir('medico');
    await escribir('camila');
    await esperar();
    await p.asentar();
    pedido().flush(respuesta({ q: 'camila' }));
    await p.asentar();
    expect(p.raiz.querySelector('tbody a[data-testid=abrir-cita]')?.getAttribute('href'))
      .toBe('/mi-agenda/citas/CIT-0001/atencion?fecha=2026-12-16');
  });

  it('avisa si no hay resultados y muestra el error del servidor con reintento', async () => {
    await abrir();
    await escribir('zzz');
    await esperar();
    await p.asentar();
    pedido().flush(respuesta({ q: 'zzz', total: 0, resultados: [] }));
    await p.asentar();
    expect(p.raiz.textContent).toContain('No se encontraron pacientes para «zzz»');
    await escribir('xx');
    await esperar();
    await p.asentar();
    pedido().flush(...problema('Búsqueda no disponible.', 503));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Búsqueda no disponible.');
    p.boton('Reintentar')!.click();
    await p.asentar();
    pedido();
  });

  it('pagina los resultados y vuelve a la primera página con otra búsqueda', async () => {
    await abrir();
    await escribir('pac');
    await esperar();
    await p.asentar();
    pedido().flush(respuesta({ q: 'pac', total: 45 }));
    await p.asentar();
    expect(p.raiz.textContent).toContain('45 resultados');
    expect(p.raiz.textContent).toContain('Página 1 de 3');
    expect(p.boton('Anterior')!.disabled).toBeTrue();
    p.boton('Siguiente')!.click();
    await p.asentar();
    expect(pedido().request.params.get('pagina')).toBe('2');
    await escribir('pac-2');
    await esperar();
    await p.asentar();
    expect(pedido().request.params.get('pagina')).toBe('1');
  });
});
