import { Component, InjectionToken, NgZone, computed, inject, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, Subject, catchError, merge, of, switchMap, timer } from 'rxjs';
import { ApiService } from '../api/api.service';
import { describirError } from '../api/errores';
import type { NotificacionMedica } from '../api/modelos';
import { AvisoErrorComponent } from './aviso-error.component';
import { etiquetaEstado } from './estados';
import { fechaEnZona, fechaHora } from './fechas';
import { IconoComponent } from './icono.component';
import { SesionService } from './sesion.service';

/** Pausa entre consultas del contador mientras Mi agenda está abierta (configurable para pruebas). */
export const PAUSA_RESUMEN_MS = new InjectionToken<number>('PAUSA_RESUMEN_MS', { factory: () => 60_000 });
const TAMANO = 20;

/** Temporizador fuera de Angular: el sondeo no deja la aplicación «ocupada» para siempre; cada pulso vuelve a la zona. */
function pulso(zona: NgZone, pausa: number): Observable<number> {
  return new Observable<number>((destino) => {
    const s = zona.runOutsideAngular(() => timer(0, pausa).subscribe((n) => zona.run(() => destino.next(n))));
    return () => s.unsubscribe();
  });
}

const MOTIVO: Record<NotificacionMedica['tipo'], string> = {
  cita_creada: 'Cita nueva',
  cita_recuperada: 'Cita recuperada',
  cita_reasignada: 'Cita reasignada',
  cita_actualizada: 'Cita actualizada',
  cita_cancelada: 'Cita cancelada',
};

/**
 * FE-15 (BE-18): campana de avisos del médico. Todo viene del servidor: contador, lista y lectura.
 * El servidor decide qué avisos ve cada médico; aquí no se filtra nada por seguridad.
 */
@Component({
  selector: 'app-notificaciones',
  imports: [RouterLink, AvisoErrorComponent, IconoComponent],
  templateUrl: './notificaciones.component.html',
  styleUrl: './notificaciones.component.css',
})
export class NotificacionesComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);

  /** Al abrir la vista, cada PAUSA_RESUMEN_MS y tras cada lectura: el contador siempre es el del servidor. */
  private readonly refrescar = new Subject<void>();
  private readonly resumen = toSignal(
    merge(pulso(inject(NgZone), inject(PAUSA_RESUMEN_MS)), this.refrescar).pipe(
      switchMap(() => this.api.resumenNotificaciones().pipe(catchError(() => of(null)))),
    ),
    { initialValue: null },
  );
  protected readonly noLeidas = computed(() => this.resumen()?.noLeidas ?? null);
  /** Completa el nombre accesible del botón con el texto visible: «Notificaciones (3 sin leer)». */
  protected readonly sinLeer = computed(() => {
    const n = this.noLeidas();
    return n === null ? '' : `(${n === 0 ? 'ninguna' : n} sin leer)`;
  });

  protected readonly abierto = signal(false);
  protected readonly soloNoLeidas = signal(false);
  protected readonly pagina = signal(1);
  protected readonly lista = rxResource({
    request: () => (this.abierto() ? { soloNoLeidas: this.soloNoLeidas(), pagina: this.pagina() } : undefined),
    loader: ({ request }) => this.api.notificaciones(request!.soloNoLeidas, request!.pagina, TAMANO),
  });
  protected readonly errorLista = computed(() => {
    const e = this.lista.error();
    return e ? describirError(e) : null;
  });
  /** Lecturas confirmadas por el servidor en esta vista (id → leidaEn). */
  private readonly leidas = signal<Record<string, string>>({});
  protected readonly enviando = signal<string | null>(null);
  protected readonly errorLectura = signal<{ id: string; mensaje: string } | null>(null);
  protected readonly paginas = computed(() => {
    const r = this.lista.value();
    return r ? Math.max(1, Math.ceil(r.total / r.tamanoPagina)) : 1;
  });

  protected readonly motivo = MOTIVO;
  protected readonly etiquetaEstado = etiquetaEstado;
  private readonly zona = computed(() => this.sesion.reloj()?.zona ?? 'America/Santiago');

  protected alternar(): void {
    this.abierto.update((a) => !a);
  }

  protected filtrar(solo: boolean): void {
    this.soloNoLeidas.set(solo);
    this.pagina.set(1);
  }

  protected leida(n: NotificacionMedica): boolean {
    return n.leida || n.id in this.leidas();
  }

  protected fechaCita(n: NotificacionMedica): string {
    return fechaHora(n.cita.inicio, this.zona());
  }

  protected avisadaEn(n: NotificacionMedica): string {
    return fechaHora(n.creadaEn, this.zona());
  }

  /** La agenda se abre en el día de la cita (cita.inicio), nunca en el día del aviso. */
  protected destino(n: NotificacionMedica): Record<string, string> {
    return { fecha: fechaEnZona(n.cita.inicio, this.zona()), cita: n.citaId };
  }

  protected marcar(n: NotificacionMedica): void {
    if (this.leida(n) || this.enviando()) return;
    this.enviando.set(n.id);
    this.errorLectura.set(null);
    this.api.leerNotificacion(n.id).subscribe({
      next: (r) => {
        this.leidas.update((l) => ({ ...l, [r.id]: r.leidaEn }));
        this.enviando.set(null);
        this.refrescar.next();
      },
      error: (e: unknown) => {
        this.enviando.set(null);
        this.errorLectura.set({ id: n.id, mensaje: describirError(e).detalle });
      },
    });
  }

  /** Abrir la cita también la da por leída. */
  protected abrir(n: NotificacionMedica): void {
    this.marcar(n);
    this.abierto.set(false);
  }
}
