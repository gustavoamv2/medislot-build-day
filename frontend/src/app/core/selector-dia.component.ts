import { Component, computed, inject } from '@angular/core';
import { sumarDias } from './fechas';
import { SesionService } from './sesion.service';

/** Cambia el día en pantalla. Es compartido: al pasar de sección se mantiene. */
@Component({
  selector: 'app-selector-dia',
  template: `
    <button type="button" (click)="mover(-1)">Día anterior</button>
    <button type="button" [disabled]="esHoy()" (click)="sesion.elegirFecha(null)">Hoy</button>
    <button type="button" (click)="mover(1)">Día siguiente</button>
    <label class="solo-lectores" for="fecha">Ir a una fecha</label>
    <input id="fecha" type="date" [value]="sesion.fecha() ?? ''" (change)="ir($event)">
  `,
  styles: `:host { display: flex; flex-wrap: wrap; gap: .5rem; }`,
})
export class SelectorDiaComponent {
  protected readonly sesion = inject(SesionService);
  protected readonly esHoy = computed(() => this.sesion.fecha() === this.sesion.fechaHoy());

  protected mover(dias: number): void {
    const fecha = this.sesion.fecha();
    if (fecha) this.sesion.elegirFecha(sumarDias(fecha, dias));
  }

  protected ir(evento: Event): void {
    const { value } = evento.target as HTMLInputElement;
    if (value) this.sesion.elegirFecha(value);
  }
}
