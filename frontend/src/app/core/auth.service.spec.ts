import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { SesionUsuario } from '../api/modelos';
import { AuthService, enlacesPara, inicioPara } from './auth.service';

export const SESION_SECRETARIA: SesionUsuario = {
  usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Secretaria de demostración', rol: 'secretaria',
  centros: [{ id: 'CEN-01', nombre: 'Centro ficticio' }], profesionalId: null,
  permisos: ['agenda:read', 'agenda:write', 'ofertas:write', 'recordatorios:write'],
};

describe('AuthService', () => {
  let auth: AuthService;
  let servidor: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    auth = TestBed.inject(AuthService);
    servidor = TestBed.inject(HttpTestingController);
  });
  afterEach(() => servidor.verify());

  const problema = (status: number) => [
    { title: 'Aviso', detail: 'x', status, codigo: 'X', correlationId: 'c' },
    { status, statusText: 'Error' },
  ] as const;

  it('pregunta al servidor por la sesión actual y la adopta', () => {
    auth.comprobar();
    expect(auth.estado()).toBe('comprobando');
    servidor.expectOne({ method: 'GET', url: '/api/auth/me' }).flush(SESION_SECRETARIA);
    expect(auth.estado()).toBe('con-sesion');
    expect(auth.sesion()?.usuarioId).toBe('SEC-DEMO-01');
    expect(auth.rol()).toBe('secretaria');
  });

  it('sin sesión (401) pide iniciar sesión', () => {
    auth.comprobar();
    servidor.expectOne('/api/auth/me').flush(...problema(401));
    expect(auth.estado()).toBe('sin-sesion');
    expect(auth.sesion()).toBeNull();
  });

  it('si el servidor no publica autenticación (404) usa el modo del contrato v1.0.1 y lo declara', () => {
    auth.comprobar();
    servidor.expectOne('/api/auth/me').flush(...problema(404));
    expect(auth.estado()).toBe('sin-autenticacion');
  });

  it('un fallo de red no inventa una sesión: muestra el error', () => {
    auth.comprobar();
    servidor.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    expect(auth.estado()).toBe('error');
    expect(auth.error()?.titulo).toBe('Sin conexión con el servidor');
  });

  it('inicia sesión sin guardar la contraseña en el navegador', () => {
    localStorage.clear();
    sessionStorage.clear();
    let resultado: boolean | undefined;
    auth.entrar({ usuario: 'secretaria.demo', contrasena: 'clave-de-prueba' }).subscribe((r) => (resultado = r));
    const pedido = servidor.expectOne({ method: 'POST', url: '/api/auth/login' });
    expect(pedido.request.body).toEqual({ usuario: 'secretaria.demo', contrasena: 'clave-de-prueba' });
    pedido.flush(SESION_SECRETARIA);
    expect(resultado).toBeTrue();
    expect(auth.estado()).toBe('con-sesion');
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(JSON.stringify(auth.sesion())).not.toContain('clave-de-prueba');
  });

  it('con credenciales incorrectas da un mensaje genérico', () => {
    let resultado: boolean | undefined;
    auth.entrar({ usuario: 'x', contrasena: 'y' }).subscribe((r) => (resultado = r));
    servidor.expectOne('/api/auth/login').flush(...problema(401));
    expect(resultado).toBeFalse();
    expect(auth.estado()).toBe('sin-sesion');
    expect(auth.error()?.detalle).toBe('Usuario o contraseña incorrectos.');
  });

  it('cierra la sesión en el servidor y la olvida', () => {
    auth.adoptar(SESION_SECRETARIA);
    auth.salir().subscribe();
    servidor.expectOne({ method: 'POST', url: '/api/auth/logout' }).flush(null, { status: 204, statusText: 'No Content' });
    expect(auth.estado()).toBe('sin-sesion');
    expect(auth.sesion()).toBeNull();
    expect(auth.aviso()).toBe('Cerraste la sesión.');
  });

  it('una sesión vencida vuelve al inicio con aviso', () => {
    auth.adoptar(SESION_SECRETARIA);
    auth.caducada();
    expect(auth.estado()).toBe('sin-sesion');
    expect(auth.aviso()).toBe('Tu sesión terminó. Vuelve a ingresar.');
  });
});

describe('navegación por rol', () => {
  const textos = (rol: Parameters<typeof enlacesPara>[0], permisos: string[] = []) =>
    enlacesPara(rol, permisos).map((e) => e.texto);

  it('secretaria: agenda, lista de espera, cupos y recordatorios', () => {
    expect(textos('secretaria')).toEqual(['Agenda', 'Lista de espera', 'Cupos liberados', 'Recordatorios', 'Buscar pacientes']);
    expect(inicioPara('secretaria')).toBe('/agenda');
  });

  it('médico: su agenda', () => {
    expect(textos('medico')).toEqual(['Mi agenda', 'Buscar pacientes']);
    expect(inicioPara('medico')).toBe('/mi-agenda');
  });

  it('jefatura: indicadores', () => {
    expect(textos('jefatura')).toEqual(['Panel de jefatura']);
    expect(inicioPara('jefatura')).toBe('/panel');
  });

  it('los escenarios demo solo aparecen con el permiso de demo', () => {
    expect(textos('secretaria', ['agenda:read', 'demo:reset'])).toContain('Escenarios demo');
    expect(textos('secretaria', ['agenda:read'])).not.toContain('Escenarios demo');
    expect(textos('jefatura', ['reportes:read', 'ofertas:read'])).not.toContain('Escenarios demo');
  });
});
