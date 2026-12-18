import { LiveAnnouncer } from '@angular/cdk/a11y';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { AppComponent } from './app.component';
import { routes } from './app.routes';
import { mockApiInterceptor } from './mocks/mock-api.interceptor';

describe('AppComponent', () => {
  let fixture: ComponentFixture<AppComponent>;
  let raiz: HTMLElement;

  const montar = (conMocks: boolean) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors(conMocks ? [mockApiInterceptor] : [])),
        provideHttpClientTesting(),
      ],
    });
    fixture = TestBed.createComponent(AppComponent);
    raiz = fixture.nativeElement;
    fixture.detectChanges();
  };

  const estabilizar = () => {
    tick(500);
    fixture.detectChanges();
    tick(500);
    fixture.detectChanges();
  };

  const ir = (url: string) => {
    void TestBed.inject(Router).navigateByUrl(url);
    estabilizar();
  };

  const elegir = (selector: string, valor: string) => {
    const select = raiz.querySelector<HTMLSelectElement>(selector)!;
    select.value = valor;
    select.dispatchEvent(new Event('change'));
    estabilizar();
  };

  it('muestra la hora y la fecha que entrega el servidor', fakeAsync(() => {
    montar(true);
    ir('/');
    const reloj = raiz.querySelector('[data-testid=reloj]')?.textContent;
    expect(reloj).toContain('12:00');
    expect(reloj).toContain('miércoles 16 de diciembre de 2026');
    expect(reloj).toContain('Hora simulada');
    discardPeriodicTasks();
  }));

  it('abre la agenda por defecto y la marca como página actual', fakeAsync(() => {
    montar(true);
    ir('/');
    expect(TestBed.inject(Router).url).toBe('/agenda');
    expect(raiz.querySelector('nav [aria-current=page]')?.textContent?.trim()).toBe('Agenda');
    discardPeriodicTasks();
  }));

  it('cada enlace de navegación lleva a una página con título propio', fakeAsync(() => {
    montar(true);
    ir('/');
    const enlaces = Array.from(raiz.querySelectorAll<HTMLAnchorElement>('nav a'));
    expect(enlaces.map((a) => a.textContent?.trim())).toEqual([
      'Agenda', 'Lista de espera', 'Cupos liberados', 'Recordatorios', 'Panel de jefatura', 'Escenarios demo',
    ]);
    for (const enlace of enlaces) {
      enlace.click();
      estabilizar();
      expect(raiz.querySelector('main h1')?.textContent?.trim()).toBe(enlace.textContent!.trim());
    }
    discardPeriodicTasks();
  }));

  it('identifica la marca propia y el modo demo con datos ficticios', fakeAsync(() => {
    montar(true);
    ir('/');
    const cabecera = raiz.querySelector('header.cabecera')!;
    expect(cabecera.textContent).toContain('MediSlot');
    expect(cabecera.querySelector('[data-testid=modo-demo]')?.textContent?.trim()).toBe('Demo · datos ficticios');
    expect(raiz.querySelector('img')).toBeNull();
    discardPeriodicTasks();
  }));

  it('anuncia el cambio de página a lectores de pantalla', fakeAsync(() => {
    montar(true);
    ir('/');
    const anunciar = spyOn(TestBed.inject(LiveAnnouncer), 'announce');
    ir('/cupos');
    expect(anunciar).toHaveBeenCalledOnceWith('Cupos liberados · MediSlot');
    discardPeriodicTasks();
  }));

  it('informa una dirección inexistente', fakeAsync(() => {
    montar(true);
    ir('/no-existe');
    expect(raiz.querySelector('main h1')?.textContent).toContain('Página no encontrada');
    discardPeriodicTasks();
  }));

  it('muestra los totales del día y los actualiza al cambiar de centro', fakeAsync(() => {
    montar(true);
    ir('/');
    const total = (estado: string) =>
      raiz.querySelector(`[data-estado=${estado}] dd`)?.textContent?.trim();
    expect(total('atendida')).toBe('39');
    expect(total('no_asistio')).toBe('9');
    elegir('#centro', 'CEN-02');
    expect(raiz.querySelector('main')?.textContent).toContain('No hay citas');
    discardPeriodicTasks();
  }));

  it('muestra el error inicial y permite reintentar', fakeAsync(() => {
    montar(false);
    ir('/');
    const servidor = TestBed.inject(HttpTestingController);
    servidor.expectOne('/api/secretarias').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Sin conexión con el servidor');
    servidor.match(() => true);
    raiz.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    expect(servidor.match('/api/secretarias').length).toBe(1);
  }));
});
