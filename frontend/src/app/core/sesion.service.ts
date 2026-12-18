import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Subscription, catchError, exhaustMap, forkJoin, of, timer } from 'rxjs';
import { ApiService } from '../api/api.service';
import { describirError, type ErrorVisible } from '../api/errores';
import type { Catalogos, Reloj, SesionUsuario, Usuario } from '../api/modelos';
import { fechaEnZona } from './fechas';

export const INTERVALO_RELOJ_MS = 30_000;

/** Quien actúa: con autenticación lo decide el servidor; sin ella, el usuario simulado elegido. */
export type Actor = Pick<Usuario, 'id' | 'nombre' | 'centroId'> & { rol?: string };

/** Actor, centro en pantalla y reloj del servidor. La autenticación vive en AuthService. */
@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly api = inject(ApiService);
  private suscripcion = new Subscription();

  readonly fase = signal<'cargando' | 'lista' | 'error'>('cargando');
  readonly error = signal<ErrorVisible | null>(null);
  readonly usuarios = signal<Usuario[]>([]);
  readonly catalogos = signal<Catalogos | null>(null);
  readonly usuario = signal<Actor | null>(null);
  /** Centros que permite la sesión autenticada; null = todos los del catálogo (modo v1.0.1). */
  private readonly centrosPermitidos = signal<string[] | null>(null);
  readonly centroId = signal<string | null>(null);
  readonly reloj = signal<Reloj | null>(null);
  readonly relojDesactualizado = signal(false);

  readonly centros = computed(() => {
    const permitidos = this.centrosPermitidos();
    return (this.catalogos()?.centros ?? []).filter((c) => !permitidos || permitidos.includes(c.id));
  });
  readonly fechaHoy = computed(() => {
    const reloj = this.reloj();
    return reloj && fechaEnZona(reloj.ahora, reloj.zona);
  });

  private readonly fechaElegida = signal<string | null>(null);
  /** Día en pantalla, compartido entre secciones. Sin elección, sigue al servidor. */
  readonly fecha = computed(() => this.fechaElegida() ?? this.fechaHoy());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.suscripcion.unsubscribe());
  }

  iniciar(autenticada?: SesionUsuario | null): void {
    this.suscripcion.unsubscribe();
    this.fase.set('cargando');
    this.error.set(null);
    if (autenticada) {
      this.iniciarAutenticada(autenticada);
      return;
    }
    this.centrosPermitidos.set(null);
    this.suscripcion = forkJoin({
      usuarios: this.api.usuarios(),
      catalogos: this.api.catalogos(),
      reloj: this.api.reloj(),
    }).subscribe({
      next: ({ usuarios, catalogos, reloj }) => {
        this.usuarios.set(usuarios);
        this.catalogos.set(catalogos);
        this.recibirReloj(reloj);
        const inicial = usuarios.find((u) => u.rol === 'secretaria') ?? usuarios[0];
        if (inicial) this.elegirUsuario(inicial.id);
        this.fase.set('lista');
        this.seguirReloj();
      },
      error: (e: unknown) => {
        this.error.set(describirError(e));
        this.fase.set('error');
      },
    });
  }

  private iniciarAutenticada(s: SesionUsuario): void {
    this.usuarios.set([]);
    this.centrosPermitidos.set(s.centros.map((c) => c.id));
    this.usuario.set({ id: s.usuarioId, nombre: s.nombreCompleto, centroId: s.centros[0]?.id ?? '' });
    this.centroId.set(s.centros[0]?.id ?? null);
    this.suscripcion = forkJoin({ catalogos: this.api.catalogos(), reloj: this.api.reloj() }).subscribe({
      next: ({ catalogos, reloj }) => {
        this.catalogos.set(catalogos);
        this.recibirReloj(reloj);
        this.fase.set('lista');
        this.seguirReloj();
      },
      error: (e: unknown) => {
        this.error.set(describirError(e));
        this.fase.set('error');
      },
    });
  }

  /** Al cerrar sesión: nada de la sesión anterior queda en pantalla ni sigue pidiendo datos. */
  detener(): void {
    this.suscripcion.unsubscribe();
    this.usuario.set(null);
    this.usuarios.set([]);
    this.centroId.set(null);
    this.fechaElegida.set(null);
    this.fase.set('cargando');
  }

  elegirUsuario(id: string): void {
    const usuario = this.usuarios().find((u) => u.id === id);
    if (!usuario) return;
    this.usuario.set(usuario);
    this.centroId.set(usuario.centroId);
  }

  elegirCentro(id: string): void {
    this.centroId.set(id);
  }

  elegirFecha(fecha: string | null): void {
    this.fechaElegida.set(fecha);
  }

  recibirReloj(reloj: Reloj): void {
    this.reloj.set(reloj);
    this.relojDesactualizado.set(false);
  }

  /** La hora nunca avanza en el cliente: se vuelve a pedir al servidor (D6). */
  private seguirReloj(): void {
    this.suscripcion = timer(INTERVALO_RELOJ_MS, INTERVALO_RELOJ_MS)
      .pipe(exhaustMap(() => this.api.reloj().pipe(catchError(() => of(null)))))
      .subscribe((reloj) => (reloj ? this.recibirReloj(reloj) : this.relojDesactualizado.set(true)));
  }
}
