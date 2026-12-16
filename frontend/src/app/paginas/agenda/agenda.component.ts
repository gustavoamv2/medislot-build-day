import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { describirError, type ErrorVisible } from '../../api/errores';
import type { Agenda } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ESTADOS_CITA } from '../../core/estados';
import { fechaLarga } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';

type Carga =
  | { tipo: 'cargando' }
  | { tipo: 'lista'; agenda: Agenda }
  | { tipo: 'error'; error: ErrorVisible };

/** Resumen del día. La grilla, los filtros y las acciones se agregan en FE-02. */
@Component({
  selector: 'app-agenda',
  imports: [AvisoErrorComponent],
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.css',
})
export class AgendaComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly intento = signal(0);

  protected readonly estados = ESTADOS_CITA;
  protected readonly carga = signal<Carga>({ tipo: 'cargando' });
  protected readonly fecha = computed(() => {
    const fecha = this.sesion.fechaHoy();
    return fecha && fechaLarga(fecha);
  });
  private readonly consulta = computed(() => {
    const fecha = this.sesion.fechaHoy();
    const centroId = this.sesion.centroId();
    return fecha && centroId ? { fecha, centroId, intento: this.intento() } : null;
  }, {
    // El reloj se renueva cada 30 s: solo recargar si cambia algo de la consulta.
    equal: (a, b) =>
      a?.fecha === b?.fecha && a?.centroId === b?.centroId && a?.intento === b?.intento,
  });

  constructor() {
    toObservable(this.consulta)
      .pipe(
        switchMap((consulta) => {
          const cargando: Carga = { tipo: 'cargando' };
          if (!consulta) return of(cargando);
          const { fecha, centroId } = consulta;
          return this.api.agenda({ fecha, centroId }).pipe(
            map((agenda): Carga => ({ tipo: 'lista', agenda })),
            catchError((e: unknown) => of<Carga>({ tipo: 'error', error: describirError(e) })),
            startWith(cargando),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((carga) => this.carga.set(carga));
  }

  protected reintentar(): void {
    this.intento.update((n) => n + 1);
  }
}
