import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type AvisoCita, AvisosCitasComponent } from './avisos-citas.component';
import { SesionService } from './sesion.service';

/** Datos solo de prueba: la aplicación no muestra avisos hasta que BE-18 los persista. */
const AVISOS: AvisoCita[] = [
  { citaId: 'CIT-0101', tipo: 'nueva', pendienteRevision: true, inicio: '2026-12-18T10:00:00-03:00', centroId: 'CEN-01', pacienteId: 'PAC-101' },
  { citaId: 'CIT-0102', tipo: 'reasignada', pendienteRevision: false, inicio: '2026-12-19T11:30:00-03:00', centroId: 'CEN-01', pacienteId: 'PAC-102' },
];

describe('AvisosCitasComponent (FE-15, a la espera de BE-18)', () => {
  let fixture: ComponentFixture<AvisosCitasComponent>;
  let raiz: HTMLElement;
  const montar = (avisos: AvisoCita[] | null) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(SesionService).reloj.set({ ahora: '2026-12-16T12:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
    fixture = TestBed.createComponent(AvisosCitasComponent);
    fixture.componentRef.setInput('avisos', avisos);
    fixture.detectChanges();
    raiz = fixture.nativeElement;
  };

  it('cuenta las citas nuevas o reasignadas y marca las pendientes de revisión', () => {
    montar(AVISOS);
    expect(raiz.querySelector('h2')!.textContent).toContain('2 citas nuevas o reasignadas');
    const filas = Array.from(raiz.querySelectorAll('li'));
    expect(filas[0].textContent).toContain('Nueva');
    expect(filas[0].textContent).toContain('Pendiente de revisión');
    expect(filas[1].textContent).toContain('Reasignada');
    expect(filas[1].textContent).not.toContain('Pendiente de revisión');
  });

  it('lleva directo a la cita en la agenda de su fecha', () => {
    montar(AVISOS);
    expect(raiz.querySelector('li a')!.getAttribute('href')).toBe('/agenda?fecha=2026-12-18&centro=CEN-01&cita=CIT-0101');
    expect(raiz.querySelector('li')!.textContent).toContain('18-12-2026 10:00');
  });

  it('sin servicio de avisos no muestra nada ni inventa cantidades', () => {
    montar(null);
    expect(raiz.textContent!.trim()).toBe('');
  });

  it('sin avisos lo dice', () => {
    montar([]);
    expect(raiz.textContent).toContain('No hay citas nuevas ni reasignadas.');
  });
});
