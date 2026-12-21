import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, flush, tick } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/auth.service';
import { SesionService } from '../../core/sesion.service';
import { mockApiInterceptor, reiniciarMocks, sesionDePrueba } from '../../mocks/mock-api.interceptor';
import { AgendaComponent } from './agenda.component';

describe('Agenda con datos de prueba', () => {
  let fixture: ComponentFixture<AgendaComponent>;
  let raiz: HTMLElement;

  const estabilizar = () => {
    for (let i = 0; i < 3; i++) {
      tick(200);
      fixture.detectChanges();
    }
  };
  const montar = () => {
    reiniciarMocks();
    sesionDePrueba('secretaria');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([mockApiInterceptor]))],
    });
    TestBed.inject(SesionService).iniciar();
    tick(200);
    fixture = TestBed.createComponent(AgendaComponent);
    raiz = fixture.nativeElement;
    document.body.appendChild(raiz);
    fixture.detectChanges();
    estabilizar();
  };
  const boton = (texto: string, dentro: ParentNode = raiz) =>
    Array.from(dentro.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === texto)!;
  const pulsar = (b: HTMLButtonElement) => {
    b.click();
    estabilizar();
  };
  const elegir = (id: string, valor: string) => {
    const control = raiz.querySelector<HTMLSelectElement>(`#${id}`)!;
    control.value = valor;
    control.dispatchEvent(new Event('change'));
    estabilizar();
  };
  const cita = (id: string) => raiz.querySelector<HTMLButtonElement>(`button[data-cita=${id}]`);
  const citas = () => raiz.querySelectorAll('button[data-cita]').length;

  afterEach(() => raiz.remove());

  it('muestra las 51 citas en 8 profesionales y avanza de día', fakeAsync(() => {
    montar();
    expect(citas()).toBe(51);
    expect(raiz.querySelectorAll('thead th[scope=col]').length).toBe(9);
    pulsar(boton('Día siguiente'));
    expect(raiz.querySelector('.fecha')?.textContent).toContain('jueves 17 de diciembre');
    expect(cita('CIT-0068')?.textContent).toContain('Confirmada');
    pulsar(boton('Hoy'));
    expect(cita('CIT-0049')?.textContent).toContain('Riesgo');
    discardPeriodicTasks();
  }));

  it('combina filtros y permite limpiarlos', fakeAsync(() => {
    montar();
    elegir('filtro-especialidad', '3');
    elegir('filtro-estado', 'confirmada');
    expect(citas()).toBe(2);
    elegir('filtro-profesional', 'PROF-02');
    expect(raiz.textContent).toContain('Ninguna cita en estado Confirmada con los filtros actuales');
    pulsar(boton('Limpiar filtros'));
    expect(citas()).toBe(51);
    discardPeriodicTasks();
  }));

  describe('tarjetas de estado como filtro (FE-10)', () => {
    const tarjeta = (estado: string) => raiz.querySelector<HTMLButtonElement>(`button[data-estado=${estado}]`)!;
    const conteo = (estado: string) => Number(tarjeta(estado).querySelector('.numero')?.textContent);

    it('filtran por estado, se destacan y se quitan al volver a pulsarlas, sin perder los contadores', fakeAsync(() => {
      montar();
      const antes = ['agendada', 'confirmada', 'atendida'].map(conteo);
      expect(tarjeta('confirmada').getAttribute('aria-pressed')).toBe('false');
      pulsar(tarjeta('confirmada'));
      expect(citas()).toBe(antes[1]);
      expect(tarjeta('confirmada').getAttribute('aria-pressed')).toBe('true');
      expect(tarjeta('confirmada').classList).toContain('activa');
      expect(['agendada', 'confirmada', 'atendida'].map(conteo)).toEqual(antes);
      expect(raiz.querySelector<HTMLSelectElement>('#filtro-estado')!.value).toBe('confirmada');
      expect(raiz.querySelector('[data-testid=resumen-filtro]')?.textContent)
        .toContain(`${antes[1]} de 51 citas · Confirmada`);
      pulsar(tarjeta('confirmada'));
      expect(citas()).toBe(51);
      expect(tarjeta('confirmada').getAttribute('aria-pressed')).toBe('false');
      discardPeriodicTasks();
    }));

    it('se combinan con el profesional y los contadores siguen al resto de los filtros', fakeAsync(() => {
      montar();
      elegir('filtro-profesional', 'PROF-01');
      const total = citas();
      const atendidas = conteo('atendida');
      pulsar(tarjeta('atendida'));
      expect(citas()).toBe(atendidas);
      expect(citas()).toBeLessThan(total);
      pulsar(tarjeta('llego'));
      expect(tarjeta('atendida').getAttribute('aria-pressed')).toBe('false');
      expect(raiz.textContent).toContain('Ninguna cita en estado Llegó');
      expect(tarjeta('llego')).toBeTruthy();
      discardPeriodicTasks();
    }));
  });

  it('mantiene el panel y su resultado aunque la cita salga del filtro', fakeAsync(() => {
    montar();
    elegir('filtro-estado', 'agendada');
    pulsar(cita('CIT-0049')!);
    pulsar(boton('Confirmar cita'));
    expect(cita('CIT-0049')).toBeNull();
    const panel = raiz.querySelector('aside')!;
    expect(panel.textContent).toContain('Confirmada');
    expect(boton('Registrar llegada', panel)).toBeDefined();
    discardPeriodicTasks();
  }));

  it('cancela CIT-0068 y muestra el cupo liberado', fakeAsync(() => {
    montar();
    pulsar(boton('Día siguiente'));
    pulsar(cita('CIT-0068')!);
    pulsar(boton('Cancelar cita'));
    pulsar(boton('Cancelar cita', TestBed.inject(OverlayContainer).getContainerElement()));
    expect(cita('CIT-0068')?.textContent).toContain('Cancelada');
    expect(raiz.querySelector('aside [role=status]')?.textContent).toContain('Se liberó un cupo');
    discardPeriodicTasks();
    flush();
  }));

  it('mantiene visible la cita elegida cuando el panel angosta la grilla', fakeAsync(() => {
    montar();
    raiz.style.cssText = 'display: block; width: 700px';
    pulsar(cita('CIT-0008')!);
    const derecha = (e: Element) => e.getBoundingClientRect().right;
    expect(derecha(cita('CIT-0008')!)).toBeLessThanOrEqual(derecha(raiz.querySelector('.desplazable')!));
    discardPeriodicTasks();
  }));

  it('ofrece filtrar solo por las especialidades que se atienden en el centro', fakeAsync(() => {
    montar();
    const opciones = Array.from(raiz.querySelectorAll('#filtro-especialidad option')).map((o) => o.textContent);
    expect(opciones.length).toBe(7);
    TestBed.inject(SesionService).elegirCentro('CEN-02');
    estabilizar();
    expect(raiz.querySelectorAll('#filtro-especialidad option').length).toBe(1);
    discardPeriodicTasks();
  }));

  it('abre la cita de la ruta que sugieren los escenarios demo', async () => {
    reiniciarMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([mockApiInterceptor])),
      ],
    });
    const sesion = TestBed.inject(SesionService);
    const cuenta = sesionDePrueba('secretaria');
    TestBed.inject(AuthService).adoptar(cuenta);
    sesion.iniciar(cuenta);
    await new Promise((r) => setTimeout(r, 300));
    const arnes = await RouterTestingHarness.create('/agenda?fecha=2026-12-17&centro=CEN-01&cita=CIT-0068');
    raiz = arnes.routeNativeElement!;
    arnes.detectChanges();
    await new Promise((r) => setTimeout(r, 300));
    arnes.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/agenda');
    expect(sesion.fecha()).toBe('2026-12-17');
    expect(raiz.querySelector('aside')?.textContent).toContain('CIT-0068');
  });

  it('al cerrar el panel devuelve el foco a la cita, y al cambiar de día lo cierra', fakeAsync(() => {
    montar();
    pulsar(cita('CIT-0049')!);
    expect(raiz.querySelector('aside')?.contains(document.activeElement)).toBeTrue();
    pulsar(boton('Cerrar'));
    expect(raiz.querySelector('aside')).toBeNull();
    expect(document.activeElement).toBe(cita('CIT-0049'));
    pulsar(cita('CIT-0049')!);
    pulsar(boton('Día siguiente'));
    expect(raiz.querySelector('aside')).toBeNull();
    discardPeriodicTasks();
  }));
});
