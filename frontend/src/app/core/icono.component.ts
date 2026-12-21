import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Trazos propios de MediSlot, en una grilla de 24 px con línea de 2 px. */
const TRAZOS = {
  agenda: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
  espera: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  cupo: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5',
  recordatorio: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  indicadores: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6',
  demo: 'M9 3h6M10 3v6l-5.2 9.1A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.9L14 9V3M7.5 15h9',
  reloj: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2',
  usuario: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21a8 8 0 0 1 16 0',
  centro: 'M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M3 21h18M9 7h2M13 7h2M9 11h2M13 11h2M10.5 21v-5h3v5',
  alerta: 'M12 3.5l9.5 16.5h-19zM12 10v4M12 17h.01',
  check: 'M4 12.5l5 5L20 6.5',
  cerrar: 'M6 6l12 12M18 6L6 18',
  flecha: 'M5 12h14M13 6l6 6-6 6',
  actualizar: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4',
  buscar: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20',
  filtro: 'M4 5h16l-6 7.5V19l-4 2v-8.5z',
  telefono: 'M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  salir: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10',
} as const;

export type NombreIcono = keyof typeof TRAZOS;

/** Icono decorativo: el texto vecino siempre dice lo mismo, por eso queda oculto a lectores de pantalla. */
@Component({
  selector: 'app-icono',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path [attr.d]="trazo()" />
    </svg>
  `,
  styles: `
    :host { display: inline-flex; flex: none; width: 1.25em; height: 1.25em; }
    svg { width: 100%; height: 100%; }
  `,
})
export class IconoComponent {
  readonly nombre = input.required<NombreIcono>();
  protected readonly trazo = computed(() => TRAZOS[this.nombre()]);
}
