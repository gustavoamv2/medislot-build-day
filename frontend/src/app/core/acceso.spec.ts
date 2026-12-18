import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { type ActivatedRouteSnapshot, Router, type RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom, isObservable, of } from 'rxjs';
import { describirError } from '../api/errores';
import { HttpErrorResponse } from '@angular/common/http';
import { accesoGuard, rolGuard, sesionInterceptor } from './acceso';
import { AuthService } from './auth.service';
import { SESION_SECRETARIA } from './auth.service.spec';

describe('acceso', () => {
  let auth: AuthService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([sesionInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  const estado = (url: string) => ({ url }) as RouterStateSnapshot;
  const ruta = (roles?: string[]) => ({ data: roles ? { roles } : {} }) as unknown as ActivatedRouteSnapshot;
  const resolver = async (r: unknown) => (isObservable(r) ? firstValueFrom(r) : r);
  const correr = (guard: typeof accesoGuard, roles?: string[], url = '/cupos') =>
    resolver(TestBed.runInInjectionContext(() => guard(ruta(roles), estado(url))));

  describe('accesoGuard', () => {
    it('sin sesión lleva al inicio de sesión y recuerda a dónde volver', async () => {
      auth.estado.set('sin-sesion');
      const r = (await correr(accesoGuard)) as UrlTree;
      expect(router.serializeUrl(r)).toBe('/login?volver=%2Fcupos');
    });

    it('espera a que termine la comprobación de la sesión', async () => {
      auth.estado.set('comprobando');
      const promesa = correr(accesoGuard);
      auth.adoptar(SESION_SECRETARIA);
      expect(await promesa).toBeTrue();
    });

    it('deja pasar en el modo sin autenticación del contrato v1.0.1', async () => {
      auth.estado.set('sin-autenticacion');
      expect(await correr(accesoGuard)).toBeTrue();
    });
  });

  describe('rolGuard', () => {
    it('un médico no entra a una sección de secretaría: ve el aviso de permiso', async () => {
      auth.adoptar({ ...SESION_SECRETARIA, rol: 'medico' });
      const r = (await correr(rolGuard, ['secretaria'])) as UrlTree;
      expect(router.serializeUrl(r)).toBe('/sin-permiso');
    });

    it('el rol correcto entra', async () => {
      auth.adoptar(SESION_SECRETARIA);
      expect(await correr(rolGuard, ['secretaria'])).toBeTrue();
    });

    it('sin autenticación en el servidor no filtra por rol', async () => {
      auth.estado.set('sin-autenticacion');
      expect(await correr(rolGuard, ['jefatura'])).toBeTrue();
    });
  });

  describe('sesionInterceptor', () => {
    let http: HttpClient;
    let servidor: HttpTestingController;
    beforeEach(() => {
      http = TestBed.inject(HttpClient);
      servidor = TestBed.inject(HttpTestingController);
      auth.adoptar(SESION_SECRETARIA);
      spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    });
    const p401 = [{ title: 'Sin sesión', detail: 'x', status: 401 }, { status: 401, statusText: 'x' }] as const;

    it('ante un 401 cierra la sesión local y vuelve al inicio de sesión', async () => {
      void router.navigateByUrl;
      const pedido = firstValueFrom(http.get('/api/agenda')).catch((e: unknown) => e);
      servidor.expectOne('/api/agenda').flush(...p401);
      expect(await pedido).toBeInstanceOf(HttpErrorResponse);
      expect(auth.estado()).toBe('sin-sesion');
      expect(auth.aviso()).toBe('Tu sesión terminó. Vuelve a ingresar.');
      expect(router.navigateByUrl).toHaveBeenCalled();
    });

    it('el 401 del propio inicio de sesión no se trata como sesión vencida', async () => {
      const pedido = firstValueFrom(http.post('/api/auth/login', {})).catch((e: unknown) => e);
      servidor.expectOne('/api/auth/login').flush(...p401);
      await pedido;
      expect(auth.estado()).toBe('con-sesion');
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('marca cada operación que modifica datos con la cabecera CSRF del servidor', () => {
      http.post('/api/auth/logout', null).subscribe();
      http.get('/api/agenda').subscribe();
      expect(servidor.expectOne('/api/auth/logout').request.headers.get('X-MediSlot-CSRF')).toBe('1');
      expect(servidor.expectOne('/api/agenda').request.headers.has('X-MediSlot-CSRF')).toBeFalse();
    });

    it('un 403 no cierra la sesión: la pantalla explica que falta permiso', async () => {
      const pedido = firstValueFrom(http.get('/api/reportes/cupos')).catch((e: unknown) => e);
      servidor.expectOne('/api/reportes/cupos').flush('', { status: 403, statusText: 'Forbidden' });
      const error = await pedido;
      expect(auth.estado()).toBe('con-sesion');
      expect(describirError(error).titulo).toBe('Sin permiso');
    });
  });

  it('describe un 401 sin cuerpo como sesión terminada', () => {
    const e = new HttpErrorResponse({ status: 401 });
    expect(describirError(e).titulo).toBe('Sesión terminada');
    void of;
  });
});
