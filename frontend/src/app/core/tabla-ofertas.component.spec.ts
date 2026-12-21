import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Oferta } from '../api/modelos';
import { SesionService } from './sesion.service';
import { TablaOfertasComponent } from './tabla-ofertas.component';

/** BE-20: datos ficticios. */
const OFERTA: Oferta = {
  id: 'OF-1', cupoId: 'CUP-1', pacienteId: 'PAC-014', actorId: 'SEC-DEMO-01', creadaEn: '2026-12-16T10:00:00-03:00',
  respuesta: 'acepto', respondidaEn: '2026-12-16T10:05:00-03:00', actorRespuestaId: 'SEC-DEMO-02',
};

describe('TablaOfertasComponent (BE-20)', () => {
  const filas = (ofertas: Oferta[]) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(SesionService).reloj.set({ ahora: '2026-12-16T12:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
    const fixture = TestBed.createComponent(TablaOfertasComponent);
    fixture.componentRef.setInput('ofertas', ofertas);
    fixture.detectChanges();
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'))
      .map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.textContent!.replace(/\s+/g, ' ').trim()));
  };

  it('muestra quién ofreció y quién registró la respuesta, con nombre y rol del servidor', () => {
    const [fila] = filas([{
      ...OFERTA,
      actor: { usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas', rol: 'secretaria' },
      actorRespuesta: { usuarioId: 'SEC-DEMO-02', nombreCompleto: 'Secretaria Ficticia Dos', rol: 'secretaria' },
    }]);
    expect(fila[1]).toBe('16-12-2026 10:00Daniela Montes Rojas (Secretaría)');
    expect(fila[3]).toBe('16-12-2026 10:05Secretaria Ficticia Dos (Secretaría)');
  });

  it('una respuesta antigua sin identidad muestra el ID técnico', () => {
    const [fila] = filas([OFERTA]);
    expect(fila[1]).toBe('16-12-2026 10:00SEC-DEMO-01');
    expect(fila[3]).toBe('16-12-2026 10:05SEC-DEMO-02');
  });
});
