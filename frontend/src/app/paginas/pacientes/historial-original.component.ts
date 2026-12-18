import { Component, input } from '@angular/core';
import type { Asistencia } from '../../api/modelos';
import { ESTADO_HISTORIAL } from '../../core/clinica';
import { fechaCorta } from '../../core/fechas';

/** Historial entregado por el desafío. Es la fuente original: no lleva médico, diagnóstico ni dato simulado. */
@Component({
  selector: 'app-historial-original',
  template: `
    <section data-testid="historial-original" aria-labelledby="titulo-historial">
      <h2 id="titulo-historial">Historial original del desafío</h2>
      <p class="suave">Asistencias registradas en los datos entregados. Sin información clínica.</p>
      @if (asistencias().length) {
        <div class="desplazable">
          <table class="tabla">
            <caption class="solo-lectores">Asistencias del paciente, de la más reciente a la más antigua</caption>
            <thead><tr><th scope="col">Fecha</th><th scope="col">Resultado</th></tr></thead>
            <tbody>
              @for (a of asistencias(); track $index) {
                <tr>
                  <td>{{ fechaCorta(a.fecha) }}</td>
                  <td><span [class]="'estado estado-' + (a.estado === 'asistio' ? 'atendida' : a.estado)">{{ etiqueta(a.estado) }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p>El historial original no tiene registros de este paciente.</p>
      }
    </section>
  `,
  styles: `
    h2 { font-size: 1.05rem; margin: 0 0 0.25rem; }
    .suave { color: var(--texto-suave); font-size: 0.9rem; margin: 0 0 0.75rem; }
  `,
})
export class HistorialOriginalComponent {
  readonly asistencias = input.required<Asistencia[]>();
  protected readonly fechaCorta = fechaCorta;
  protected etiqueta(estado: string): string {
    return ESTADO_HISTORIAL[estado] ?? estado;
  }
}
