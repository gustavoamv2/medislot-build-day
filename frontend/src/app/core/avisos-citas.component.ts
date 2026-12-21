import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fechaEnZona, fechaHora } from './fechas';
import { SesionService } from './sesion.service';

/**
 * FE-15, preparado para BE-18 (persistencia y endpoints de notificaciones, aún no publicados).
 * Forma provisional: se reemplaza por el tipo del contrato cuando Codex lo entregue. La aplicación
 * no monta este componente todavía y no hay datos simulados de avisos.
 */
export interface AvisoCita {
  citaId: string;
  tipo: 'nueva' | 'reasignada';
  pendienteRevision: boolean;
  inicio: string;
  centroId: string;
  pacienteId: string;
}

const TIPO: Record<AvisoCita['tipo'], string> = { nueva: 'Nueva', reasignada: 'Reasignada' };

@Component({
  selector: 'app-avisos-citas',
  imports: [RouterLink],
  template: `
    @if (avisos(); as lista) {
      <section class="tarjeta avisos" aria-labelledby="titulo-avisos">
        <h2 id="titulo-avisos">
          {{ lista.length }} {{ lista.length === 1 ? 'cita nueva o reasignada' : 'citas nuevas o reasignadas' }}
        </h2>
        @if (pendientes(); as n) {
          <p class="suave">{{ n }} pendiente{{ n === 1 ? '' : 's' }} de revisión.</p>
        }
        <ul>
          @for (a of lista; track a.citaId) {
            <li>
              <span class="tipo">{{ tipo[a.tipo] }}</span>
              @if (a.pendienteRevision) { <span class="pendiente">Pendiente de revisión</span> }
              <a [routerLink]="['/agenda']" [queryParams]="{ fecha: fecha(a), centro: a.centroId, cita: a.citaId }">
                {{ a.citaId }} · {{ a.pacienteId }} · {{ cuando(a) }}
              </a>
            </li>
          } @empty {
            <li class="suave">No hay citas nuevas ni reasignadas.</li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    .avisos { padding: 1rem 1.25rem; }
    h2 { margin: 0 0 .5rem; font-size: 1rem; }
    ul { list-style: none; margin: .5rem 0 0; padding: 0; display: grid; gap: .5rem; }
    li { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
    .tipo { font-weight: 600; }
    .pendiente { font-size: .8125rem; font-weight: 600; padding: .1rem .5rem; border: 1px solid currentColor; border-radius: 999px; }
  `,
})
export class AvisosCitasComponent {
  private readonly sesion = inject(SesionService);
  /** null: el servidor aún no ofrece avisos (antes de BE-18); el componente no muestra nada. */
  readonly avisos = input<AvisoCita[] | null>(null);
  protected readonly pendientes = computed(() => (this.avisos() ?? []).filter((a) => a.pendienteRevision).length);
  protected readonly tipo = TIPO;
  private readonly zona = computed(() => this.sesion.reloj()?.zona ?? 'America/Santiago');

  protected fecha(a: AvisoCita): string {
    return fechaEnZona(a.inicio, this.zona());
  }

  protected cuando(a: AvisoCita): string {
    return fechaHora(a.inicio, this.zona());
  }
}
