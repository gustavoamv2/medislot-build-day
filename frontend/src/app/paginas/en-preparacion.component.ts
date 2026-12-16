import { Component, input } from '@angular/core';

/** Destino navegable de una sección que aún no se construye. Título y texto vienen de la ruta. */
@Component({
  selector: 'app-en-preparacion',
  template: `
    <h1>{{ titulo() }}</h1>
    <p>{{ descripcion() }}</p>
    <p class="suave">Esta sección todavía no está disponible.</p>
  `,
})
export class EnPreparacionComponent {
  readonly titulo = input.required<string>();
  readonly descripcion = input.required<string>();
}
