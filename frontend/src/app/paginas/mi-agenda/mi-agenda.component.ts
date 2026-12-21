import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import type { Cita } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { nombrePaciente } from '../../core/clinica';
import { etiquetaEstado } from '../../core/estados';
import { fechaEnZona, fechaLarga, horaEnZona } from '../../core/fechas';
import { NotificacionesComponent } from '../../core/notificaciones.component';
import { SelectorDiaComponent } from '../../core/selector-dia.component';
import { SesionService } from '../../core/sesion.service';

/** Agenda personal del médico: solo lectura. El servidor filtra por el profesional de la sesión. */
@Component({
  selector: 'app-mi-agenda',
  imports: [RouterLink, AvisoErrorComponent, SelectorDiaComponent, NotificacionesComponent],
  templateUrl: './mi-agenda.component.html',
  styleUrl: './mi-agenda.component.css',
})
export class MiAgendaComponent {
  private readonly api = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly auth = inject(AuthService);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Enlace de un aviso (FE-15): ?fecha= de la cita y ?cita= para resaltarla. */
  readonly fecha = input<string>();
  readonly cita = input<string>();

  protected readonly agenda = rxResource({
    request: () => {
      const fecha = this.sesion.fecha();
      const centroId = this.sesion.centroId();
      return fecha && centroId ? { fecha, centroId } : undefined;
    },
    loader: ({ request }) => this.api.agendaMedico(request!.fecha, request!.centroId),
  });
  protected readonly error = computed(() => {
    const e = this.agenda.error();
    return e ? describirError(e) : null;
  });
  protected readonly citas = computed(() =>
    [...(this.agenda.value()?.citas ?? [])].sort((a, b) => a.inicio.localeCompare(b.inicio)),
  );
  protected readonly fechaTexto = computed(() => {
    const fecha = this.sesion.fecha();
    return fecha ? fechaLarga(fecha) : '';
  });
  protected readonly etiquetaEstado = etiquetaEstado;

  constructor() {
    effect(() => {
      const fecha = this.fecha();
      if (fecha) untracked(() => this.sesion.elegirFecha(fecha));
    });
    // Cuando llega la agenda con la cita pedida, se lleva el foco a ella.
    effect(() => {
      const id = this.cita();
      if (!id || !this.citas().some((c) => c.id === id)) return;
      afterNextRender(() => {
        const fila = this.raiz.nativeElement.querySelector<HTMLElement>(`[data-cita="${CSS.escape(id)}"]`);
        fila?.scrollIntoView({ block: 'center' });
        fila?.focus();
      }, { injector: this.injector });
    });
  }
  protected readonly nombrePaciente = nombrePaciente;

  protected fechaDe(c: Cita): string {
    return fechaEnZona(c.inicio, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  protected hora(c: Cita): string {
    return horaEnZona(c.inicio, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  /** Igual que el servidor: sin relación asistencial vigente (cancelada o ausente) no hay ficha. */
  protected conFicha(c: Cita): boolean {
    return c.estado !== 'cancelada' && c.estado !== 'no_asistio';
  }
}
