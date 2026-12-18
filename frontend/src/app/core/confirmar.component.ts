import { DIALOG_DATA, type Dialog, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { EMPTY, type Observable, map } from 'rxjs';

export interface DatosConfirmar {
  titulo: string;
  texto: string;
  accion: string;
}

/** Diálogo de confirmación; se abre con CDK Dialog y cierra con true solo si se confirma. */
@Component({
  selector: 'app-confirmar',
  template: `
    <h2 id="confirmar-titulo">{{ datos.titulo }}</h2>
    <p>{{ datos.texto }}</p>
    <div class="botones">
      <button type="button" class="volver" (click)="ref.close(false)">Volver</button>
      <button type="button" class="peligro" (click)="ref.close(true)">{{ datos.accion }}</button>
    </div>
  `,
  styles: `
    :host { display: block; padding: 1.5rem; background: var(--superficie); border-top: 4px solid var(--violeta); border-radius: 10px; box-shadow: var(--sombra-alta); }
    p { margin: 0 0 1.25rem; }
    .botones { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .5rem; }
  `,
})
export class ConfirmarComponent {
  protected readonly datos = inject<DatosConfirmar>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}

export function abrirConfirmacion(dialogo: Dialog, data: DatosConfirmar): Observable<boolean> {
  // El foco pasa al diálogo un instante después de abrirlo: una segunda pulsación no debe abrir otro.
  if (dialogo.openDialogs.length) return EMPTY;
  return dialogo
    .open<boolean>(ConfirmarComponent, {
      data,
      role: 'alertdialog',
      ariaLabelledBy: 'confirmar-titulo',
      autoFocus: '.volver',
      width: '28rem',
      maxWidth: 'calc(100vw - 2rem)',
    })
    .closed.pipe(map(Boolean));
}
