import { LiveAnnouncer } from '@angular/cdk/a11y';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import type { Rol, SesionUsuario } from './api/modelos';
import { AppComponent } from './app.component';
import { routes } from './app.routes';
import { sesionInterceptor } from './core/acceso';
import { mockApiInterceptor, reiniciarMocks, sesionDePrueba } from './mocks/mock-api.interceptor';

describe('AppComponent', () => {
  let fixture: ComponentFixture<AppComponent>;
  let raiz: HTMLElement;

  /** Con mocks y un perfil, la sesión ya está abierta; sin perfil, hay que ingresar. */
  const montar = (conMocks: boolean, perfil?: Rol, cambios: Partial<SesionUsuario> = {}) => {
    reiniciarMocks();
    if (perfil) sesionDePrueba(perfil, cambios);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors(conMocks ? [sesionInterceptor, mockApiInterceptor] : [sesionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    fixture = TestBed.createComponent(AppComponent);
    raiz = fixture.nativeElement;
    fixture.detectChanges();
  };

  const estabilizar = () => {
    for (let i = 0; i < 4; i++) {
      tick(500);
      fixture.detectChanges();
    }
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

  const escribir = (selector: string, valor: string) => {
    const campo = raiz.querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };

  const ingresar = (usuario: string, contrasena: string) => {
    escribir('#usuario-acceso', usuario);
    escribir('#contrasena', contrasena);
    raiz.querySelector<HTMLButtonElement>('form button[type=submit]')!.click();
    estabilizar();
  };

  const textosMenu = () => Array.from(raiz.querySelectorAll('nav a')).map((a) => a.textContent?.trim());

  it('muestra la hora y la fecha que entrega el servidor', fakeAsync(() => {
    montar(true, 'secretaria');
    ir('/');
    const reloj = raiz.querySelector('[data-testid=reloj]')?.textContent;
    expect(reloj).toContain('12:00');
    expect(reloj).toContain('miércoles 16 de diciembre de 2026');
    expect(reloj).toContain('Hora simulada');
    discardPeriodicTasks();
  }));

  it('abre la agenda por defecto y la marca como página actual', fakeAsync(() => {
    montar(true, 'secretaria');
    ir('/');
    expect(TestBed.inject(Router).url).toBe('/agenda');
    expect(raiz.querySelector('nav [aria-current=page]')?.textContent?.trim()).toBe('Agenda');
    discardPeriodicTasks();
  }));

  it('cada enlace de navegación lleva a una página con título propio', fakeAsync(() => {
    montar(true, 'secretaria');
    ir('/');
    const enlaces = Array.from(raiz.querySelectorAll<HTMLAnchorElement>('nav a'));
    expect(enlaces.map((a) => a.textContent?.trim())).toEqual([
      'Agenda', 'Lista de espera', 'Cupos liberados', 'Recordatorios', 'Buscar pacientes', 'Escenarios demo',
    ]);
    for (const enlace of enlaces) {
      enlace.click();
      estabilizar();
      expect(raiz.querySelector('main h1')?.textContent?.trim()).toBe(enlace.textContent!.trim());
    }
    discardPeriodicTasks();
  }));

  it('identifica la marca propia y el modo demo con datos ficticios', fakeAsync(() => {
    montar(true, 'secretaria');
    ir('/');
    const cabecera = raiz.querySelector('header.cabecera')!;
    expect(cabecera.textContent).toContain('MediSlot');
    expect(cabecera.querySelector('[data-testid=modo-demo]')?.textContent?.trim()).toBe('Demo · datos ficticios');
    expect(raiz.querySelector('img')).toBeNull();
    discardPeriodicTasks();
  }));

  it('anuncia el cambio de página a lectores de pantalla', fakeAsync(() => {
    montar(true, 'secretaria');
    ir('/');
    const anunciar = spyOn(TestBed.inject(LiveAnnouncer), 'announce');
    ir('/cupos');
    expect(anunciar).toHaveBeenCalledOnceWith('Cupos liberados · MediSlot');
    discardPeriodicTasks();
  }));

  it('informa una dirección inexistente', fakeAsync(() => {
    montar(true, 'secretaria');
    ir('/no-existe');
    expect(raiz.querySelector('main h1')?.textContent).toContain('Página no encontrada');
    discardPeriodicTasks();
  }));

  it('ofrece solo los centros de la sesión', fakeAsync(() => {
    montar(true, 'secretaria');
    ir('/');
    const opciones = Array.from(raiz.querySelectorAll<HTMLOptionElement>('#centro option')).map((o) => o.value);
    expect(opciones).toEqual(['CEN-01']);
    discardPeriodicTasks();
  }));

  it('muestra los totales del día y los actualiza al cambiar de centro', fakeAsync(() => {
    montar(true, 'secretaria', {
      centros: [{ id: 'CEN-01', nombre: 'Centro ficticio 1' }, { id: 'CEN-02', nombre: 'Centro ficticio 2' }],
    });
    ir('/');
    const total = (estado: string) =>
      raiz.querySelector(`[data-estado=${estado}] .numero`)?.textContent?.trim();
    expect(total('atendida')).toBe('39');
    expect(total('no_asistio')).toBe('9');
    elegir('#centro', 'CEN-02');
    expect(raiz.querySelector('main')?.textContent).toContain('No hay citas');
    discardPeriodicTasks();
  }));

  describe('inicio y cierre de sesión', () => {
    it('sin sesión pide ingresar y luego vuelve a la sección pedida', fakeAsync(() => {
      montar(true);
      ir('/cupos');
      expect(TestBed.inject(Router).url).toBe('/login?volver=%2Fcupos');
      expect(raiz.querySelector('header.cabecera')).toBeNull();
      expect(raiz.querySelector('main h1')?.textContent).toContain('Ingresar a MediSlot');
      ingresar('secretaria.demo', 'demo');
      expect(TestBed.inject(Router).url).toBe('/cupos');
      expect(raiz.querySelector('[data-testid=usuario-sesion]')?.textContent).toContain('Secretaria demo');
      discardPeriodicTasks();
    }));

    it('con credenciales incorrectas avisa y no entra', fakeAsync(() => {
      montar(true);
      ir('/');
      ingresar('secretaria.demo', 'otra');
      expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Usuario o contraseña incorrectos.');
      expect(TestBed.inject(Router).url).toContain('/login');
      discardPeriodicTasks();
    }));

    it('cerrar sesión vuelve al inicio y lo confirma', fakeAsync(() => {
      montar(true, 'secretaria');
      ir('/agenda');
      raiz.querySelector<HTMLButtonElement>('[data-testid=cerrar-sesion]')!.click();
      estabilizar();
      expect(TestBed.inject(Router).url).toBe('/login');
      expect(raiz.querySelector('[role=status]')?.textContent).toContain('Cerraste la sesión.');
      ir('/agenda');
      expect(TestBed.inject(Router).url).toContain('/login');
      discardPeriodicTasks();
    }));
  });

  describe('navegación por perfil', () => {
    it('jefatura entra a sus indicadores, sin citas individuales ni escenarios demo', fakeAsync(() => {
      montar(true, 'jefatura');
      ir('/');
      expect(TestBed.inject(Router).url).toBe('/panel');
      expect(textosMenu()).toEqual(['Panel de jefatura']);
      ir('/agenda');
      expect(TestBed.inject(Router).url).toBe('/sin-permiso');
      expect(raiz.querySelector('[data-testid=usuario-sesion]')?.textContent).toContain('Jefatura');
      discardPeriodicTasks();
    }));

    it('médico entra a su agenda y no puede abrir secciones de secretaría', fakeAsync(() => {
      montar(true, 'medico');
      ir('/');
      expect(TestBed.inject(Router).url).toBe('/mi-agenda');
      expect(textosMenu()).toEqual(['Mi agenda', 'Buscar pacientes']);
      ir('/cupos');
      expect(TestBed.inject(Router).url).toBe('/sin-permiso');
      expect(raiz.querySelector('main h1')?.textContent).toContain('Sin permiso');
      discardPeriodicTasks();
    }));
  });

  describe('servidor sin autenticación (contrato v1.0.1)', () => {
    const sinAutenticacion = (servidor: HttpTestingController) =>
      {
        servidor.expectOne('/api/auth/me').flush(
          { title: 'Modo clínico no habilitado', status: 404, codigo: 'MODO_CLINICO_DESHABILITADO' },
          { status: 404, statusText: 'Not Found' },
        );
        estabilizar();
      }

    it('lo declara y conserva el usuario simulado y todas las secciones', fakeAsync(() => {
      montar(false);
      ir('/');
      const servidor = TestBed.inject(HttpTestingController);
      sinAutenticacion(servidor);
      servidor.expectOne('/api/secretarias').flush([
        { id: 'U1', nombre: 'Secretaria demo', rol: 'secretaria', centroId: 'CEN-01' },
      ]);
      servidor.expectOne('/api/catalogos').flush({
        centros: [{ id: 'CEN-01', nombre: 'Uno' }], profesionales: [], boxes: [], especialidades: [],
        estados: [], tiposConsulta: [], tiposIdentificador: [],
      });
      servidor.expectOne('/api/sistema/reloj').flush({ ahora: '2026-12-16T12:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
      estabilizar();
      servidor.match(() => true);
      expect(raiz.querySelector('[data-testid=sin-autenticacion]')?.textContent).toContain('Servidor sin autenticación');
      expect(raiz.querySelector<HTMLSelectElement>('#usuario')).not.toBeNull();
      expect(textosMenu()).toEqual([
        'Agenda', 'Lista de espera', 'Cupos liberados', 'Recordatorios', 'Panel de jefatura', 'Escenarios demo',
      ]);
      discardPeriodicTasks();
    }));

    it('muestra el error inicial y permite reintentar', fakeAsync(() => {
      montar(false);
      ir('/');
      const servidor = TestBed.inject(HttpTestingController);
      sinAutenticacion(servidor);
      servidor.expectOne('/api/secretarias').error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Sin conexión con el servidor');
      servidor.match(() => true);
      raiz.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
      expect(servidor.match('/api/secretarias').length).toBe(1);
      discardPeriodicTasks();
    }));
  });
});
