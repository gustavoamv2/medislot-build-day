import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Subscription, catchError, exhaustMap, forkJoin, of, timer } from 'rxjs';
import { ApiService } from '../api/api.service';
import { describirError, type ErrorVisible } from '../api/errores';
import type { Catalogos, Reloj, Usuario } from '../api/modelos';
import { fechaEnZona } from './fechas';

export const INTERVALO_RELOJ_MS = 30_000;

/** Usuario demo, centro en pantalla y reloj del servidor. No es autenticación. */
@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly api = inject(ApiService);
  private suscripcion = new Subscription();

  readonly fase = signal<'cargando' | 'lista' | 'error'>('cargando');
  readonly error = signal<ErrorVisible | null>(null);
  readonly usuarios = signal<Usuario[]>([]);
  readonly catalogos = signal<Catalogos | null>(null);
  readonly usuario = signal<Usuario | null>(null);
  readonly centroId = signal<string | null>(null);
  readonly reloj = signal<Reloj | null>(null);
  readonly relojDesactualizado = signal(false);

  readonly centros = computed(() => this.catalogos()?.centros ?? []);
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

  iniciar(): void {
    this.suscripcion.unsubscribe();
    this.fase.set('cargando');
    this.error.set(null);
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
