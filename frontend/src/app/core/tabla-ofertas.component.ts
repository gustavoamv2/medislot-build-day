import { Component, inject, input } from '@angular/core';
import type { ActorIdentidad, Oferta } from '../api/modelos';
import { describirActor } from './clinica';
import { etiquetaRespuesta } from './estados';
import { fechaHora } from './fechas';
import { SesionService } from './sesion.service';

/** Historial de ofertas: se muestra el registro del servidor, sin reordenarlo. */
@Component({
  selector: 'app-tabla-ofertas',
  template: `
    <div class="desplazable" tabindex="0" role="region" [attr.aria-label]="titulo()">
      <table>
        <caption class="solo-lectores">{{ titulo() }}</caption>
        <thead>
          <tr>
            @if (conCupo()) { <th scope="col">Cupo</th> }
            <th scope="col">Paciente</th>
            <th scope="col">Ofrecido</th>
            <th scope="col">Respuesta</th>
            <th scope="col">Respondido</th>
          </tr>
        </thead>
        <tbody>
          @for (o of ofertas(); track o.id) {
            <tr>
              @if (conCupo()) { <td>{{ o.cupoId }}</td> }
              <td>{{ o.pacienteId }}</td>
              <td>{{ momento(o.creadaEn) }}<span class="suave">{{ quien(o.actor, o.actorId) }}</span></td>
              <td>{{ etiquetaRespuesta(o.respuesta) }}</td>
              <td>
                @if (o.respondidaEn) {
                  {{ momento(o.respondidaEn) }}<span class="suave">{{ quien(o.actorRespuesta, o.actorRespuestaId) }}</span>
                } @else {
                  <span class="suave">Sin respuesta</span>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    .desplazable { overflow-x: auto; background: var(--superficie); border: 1px solid var(--linea); border-radius: var(--radio); }
    table { width: 100%; border-collapse: collapse; font-size: .875rem; }
    th, td { padding: .5rem .75rem; text-align: left; vertical-align: top; border-bottom: 1px solid var(--linea); white-space: nowrap; }
    tbody tr:last-child td { border-bottom: 0; }
    td .suave { display: block; font-size: .8125rem; }
  `,
})
export class TablaOfertasComponent {
  private readonly sesion = inject(SesionService);

  readonly ofertas = input.required<Oferta[]>();
  readonly titulo = input('Historial de ofertas');
  readonly conCupo = input(false);

  protected readonly etiquetaRespuesta = etiquetaRespuesta;

  protected momento(instante: string): string {
    return fechaHora(instante, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  /** BE-20: identidad del servidor; en legacy, el nombre del catálogo de usuarios demo; si no, el ID técnico. */
  protected quien(actor: ActorIdentidad | undefined, id: string | null): string {
    if (actor) return describirActor(actor, id);
    return this.sesion.usuarios().find((u) => u.id === id)?.nombre ?? id ?? '';
  }
}
