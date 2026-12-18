import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SesionService } from '../../core/sesion.service';
import { AgendaComponent } from './agenda.component';

describe('AgendaComponent', () => {
  it('muestra el problema del servidor con su código de seguimiento y reintenta', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const sesion = TestBed.inject(SesionService);
    sesion.reloj.set({ ahora: '2026-12-16T12:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
    sesion.centroId.set('CEN-01');
    const servidor = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AgendaComponent);
    const raiz: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    expect(raiz.textContent).toContain('Cargando');

    servidor.expectOne((r) => r.url === '/api/agenda').flush(
      { title: 'Recurso no encontrado', status: 404, detail: 'El centro no existe.', codigo: 'X', correlationId: 'abc-1' },
      { status: 404, statusText: 'Not Found' },
    );
    fixture.detectChanges();
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('El centro no existe.');
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('abc-1');

    raiz.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    fixture.detectChanges();
    servidor.expectOne((r) => r.url === '/api/agenda' && r.params.get('fecha') === '2026-12-16');
  });
});
