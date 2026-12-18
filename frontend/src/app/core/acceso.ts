import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { type CanActivateFn, Router } from '@angular/router';
import { catchError, filter, first, map, throwError } from 'rxjs';
import type { Rol } from '../api/modelos';
import { AuthService, inicioPara } from './auth.service';

/** Espera el resultado de GET /api/auth/me antes de decidir. */
function resuelto() {
  const auth = inject(AuthService);
  return toObservable(auth.estado).pipe(
    filter((e) => e !== 'comprobando'),
    first(),
  );
}

export const accesoGuard: CanActivateFn = (_ruta, estado) => {
  const router = inject(Router);
  return resuelto().pipe(
    map((e) => (e === 'sin-sesion' ? router.createUrlTree(['/login'], { queryParams: { volver: estado.url } }) : true)),
  );
};

/** Filtro de navegación por rol. La autorización real ocurre en el servidor. */
export const rolGuard: CanActivateFn = (ruta) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = (ruta.data['roles'] as Rol[] | undefined) ?? [];
  const permiso = ruta.data['permiso'] as string | undefined;
  return resuelto().pipe(
    map((e) => {
      if (e !== 'con-sesion') return true;
      const porRol = roles.length === 0 || roles.includes(auth.rol()!);
      const porPermiso = !permiso || auth.permisos().includes(permiso);
      return porRol && porPermiso ? true : router.createUrlTree(['/sin-permiso']);
    }),
  );
};

/** La dirección raíz lleva a la sección principal de cada perfil. */
export const inicioGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return resuelto().pipe(
    map((e) => {
      if (e === 'sin-sesion') return router.createUrlTree(['/login']);
      return router.parseUrl(e === 'con-sesion' ? inicioPara(auth.rol()!) : '/agenda');
    }),
  );
};

/** Solo para /login: con sesión vigente no tiene sentido mostrarlo. */
export const soloSinSesionGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return resuelto().pipe(map((e) => (e === 'sin-sesion' || e === 'error' ? true : router.createUrlTree(['/']))));
};

const RUTAS_DE_ACCESO = ['/api/auth/login', '/api/auth/me'];

/** Un 401 del API significa que la sesión ya no vale: se olvida y se vuelve al inicio de sesión. */
export const sesionInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const modifica = req.method !== 'GET' && req.method !== 'HEAD';
  if (modifica && req.url.startsWith('/api/')) req = req.clone({ setHeaders: { 'X-MediSlot-CSRF': '1' } });
  return next(req).pipe(
    catchError((e: unknown) => {
      if (
        e instanceof HttpErrorResponse && e.status === 401 &&
        !RUTAS_DE_ACCESO.includes(req.url) && auth.estado() === 'con-sesion'
      ) {
        auth.caducada();
        const volver = router.url.startsWith('/login') ? undefined : router.url;
        void router.navigateByUrl(router.createUrlTree(['/login'], { queryParams: { volver } }));
      }
      return throwError(() => e);
    }),
  );
};
