import { Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import type { Cita } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { nombrePaciente } from '../../core/clinica';
import { etiquetaEstado } from '../../core/estados';
import { fechaEnZona, fechaLarga, horaEnZona, sumarDias } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';

/** Agenda personal del médico: solo lectura. El servidor filtra por el profesional de la sesión. */
@Component({
  selector: 'app-mi-agenda',
  imports: [RouterLink, AvisoErrorComponent],
  templateUrl: './mi-agenda.component.html',
  styleUrl: './mi-agenda.component.css',
})
export class MiAgendaComponent {
  private readonly api = inject(ApiService);
  protected readonly sesion = inject(SesionService);
  protected readonly auth = inject(AuthService);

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

  protected moverDia(dias: number): void {
    const fecha = this.sesion.fecha();
    if (fecha) this.sesion.elegirFecha(sumarDias(fecha, dias));
  }

  protected hoy(): void {
    const hoy = this.sesion.fechaHoy();
    if (hoy) this.sesion.elegirFecha(hoy);
  }
}
