import { Component, input, output } from '@angular/core';
import type { ErrorVisible } from '../api/errores';

@Component({
  selector: 'app-aviso-error',
  template: `
    <div class="aviso" role="alert">
      <p class="titulo">{{ error().titulo }}</p>
      <p>{{ error().detalle }}</p>
      @if (error().correlationId; as id) {
        <p class="seguimiento">Código de seguimiento: {{ id }}</p>
      }
      @if (reintentable()) {
        <button type="button" (click)="reintentar.emit()">Reintentar</button>
      }
    </div>
  `,
  styles: `
    .aviso { max-width: 34rem; padding: 1rem 1.25rem; background: var(--peligro-fondo); border-radius: var(--radio); }
    .aviso > * { margin: 0 0 .5rem; }
    .aviso > :last-child { margin: .5rem 0 0; }
    .titulo { font-weight: 650; color: var(--peligro); }
    .seguimiento { font-size: .8125rem; color: var(--texto-suave); overflow-wrap: anywhere; }
  `,
})
export class AvisoErrorComponent {
  readonly error = input.required<ErrorVisible>();
  readonly reintentable = input(true);
  readonly reintentar = output();
}
