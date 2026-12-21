import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { type Observable, catchError, map, of, tap } from 'rxjs';
import { describirError, type ErrorVisible } from '../api/errores';
import type { Credenciales, Rol, SesionUsuario } from '../api/modelos';
import type { NombreIcono } from './icono.component';

/**
 * - comprobando: se pregunta GET /api/auth/me.
 * - con-sesion / sin-sesion: el servidor autentica (cookie httpOnly; aquí no se guarda nada).
 * - sin-autenticacion: el servidor aún no publica /api/auth (contrato v1.0.1). Se usa el usuario
 *   simulado de siempre y la interfaz lo declara; nunca se finge una sesión.
 */
export type EstadoAcceso = 'comprobando' | 'con-sesion' | 'sin-sesion' | 'sin-autenticacion' | 'error';

export interface Enlace {
  ruta: string;
  texto: string;
  icono: NombreIcono;
}

const SECCIONES: Record<string, Enlace> = {
  agenda: { ruta: '/agenda', texto: 'Agenda', icono: 'agenda' },
  espera: { ruta: '/espera', texto: 'Lista de espera', icono: 'espera' },
  cupos: { ruta: '/cupos', texto: 'Cupos liberados', icono: 'cupo' },
  recordatorios: { ruta: '/recordatorios', texto: 'Recordatorios', icono: 'recordatorio' },
  miAgenda: { ruta: '/mi-agenda', texto: 'Mi agenda', icono: 'agenda' },
  buscar: { ruta: '/pacientes', texto: 'Buscar pacientes', icono: 'buscar' },
  panel: { ruta: '/panel', texto: 'Panel de jefatura', icono: 'indicadores' },
  demo: { ruta: '/demo', texto: 'Escenarios demo', icono: 'demo' },
};

const POR_ROL: Record<Rol, Enlace[]> = {
  secretaria: [SECCIONES['agenda'], SECCIONES['espera'], SECCIONES['cupos'], SECCIONES['recordatorios'], SECCIONES['buscar']],
  medico: [SECCIONES['miAgenda'], SECCIONES['buscar']],
  jefatura: [SECCIONES['panel']],
};

export const PERMISO_DEMO = 'demo:reset';
export const ETIQUETA_ROL: Record<Rol, string> = { secretaria: 'Secretaría', medico: 'Médico', jefatura: 'Jefatura' };

/** El menú es una ayuda de navegación: los permisos los decide el servidor en cada endpoint. */
export function enlacesPara(rol: Rol, permisos: string[]): Enlace[] {
  return [...POR_ROL[rol], ...(permisos.includes(PERMISO_DEMO) ? [SECCIONES['demo']] : [])];
}

export function inicioPara(rol: Rol): string {
  return POR_ROL[rol][0].ruta;
}

/** Modo v1.0.1: todas las secciones, como antes de existir la autenticación. */
export function enlacesSinAutenticacion(modoDemo: boolean): Enlace[] {
  const { agenda, espera, cupos, recordatorios, panel, demo } = SECCIONES;
  return [agenda, espera, cupos, recordatorios, panel, ...(modoDemo ? [demo] : [])];
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  readonly estado = signal<EstadoAcceso>('comprobando');
  readonly sesion = signal<SesionUsuario | null>(null);
  readonly error = signal<ErrorVisible | null>(null);
  /** Mensaje informativo para la pantalla de acceso (cierre o vencimiento). */
  readonly aviso = signal<string | null>(null);

  readonly rol = computed(() => this.sesion()?.rol ?? null);
  readonly permisos = computed(() => this.sesion()?.permisos ?? []);

  comprobar(): void {
    this.estado.set('comprobando');
    this.error.set(null);
    this.http.get<SesionUsuario>('/api/auth/me').subscribe({
      next: (s) => this.adoptar(s),
      error: (e: unknown) => {
        const status = e instanceof HttpErrorResponse ? e.status : -1;
        if (status === 401) this.olvidar(null);
        else if (status === 404) this.estado.set('sin-autenticacion');
        else {
          this.error.set(describirError(e));
          this.estado.set('error');
        }
      },
    });
  }

  /** Emite true si el servidor aceptó las credenciales. La contraseña no sale de esta llamada. */
  entrar(credenciales: Credenciales): Observable<boolean> {
    this.error.set(null);
    this.aviso.set(null);
    return this.http.post<SesionUsuario>('/api/auth/login', credenciales).pipe(
      tap((s) => this.adoptar(s)),
      map(() => true),
      catchError((e: unknown) => {
        const status = e instanceof HttpErrorResponse ? e.status : -1;
        this.error.set(
          status === 401
            ? { titulo: 'No se pudo iniciar sesión', detalle: 'Usuario o contraseña incorrectos.', correlationId: null }
            : describirError(e),
        );
        this.sesion.set(null);
        this.estado.set('sin-sesion');
        return of(false);
      }),
    );
  }

  salir(): Observable<void> {
    return this.http.post<void>('/api/auth/logout', null).pipe(
      catchError(() => of(undefined)),
      tap(() => this.olvidar('Cerraste la sesión.')),
      map(() => undefined),
    );
  }

  caducada(): void {
    this.olvidar('Tu sesión terminó. Vuelve a ingresar.');
  }

  adoptar(sesion: SesionUsuario): void {
    this.sesion.set(sesion);
    this.error.set(null);
    this.estado.set('con-sesion');
  }

  private olvidar(aviso: string | null): void {
    this.sesion.set(null);
    this.aviso.set(aviso);
    this.estado.set('sin-sesion');
  }
}
