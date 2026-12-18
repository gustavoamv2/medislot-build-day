import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';

/** Punto de entrada del perfil Médico. La agenda personal y la ficha llegan en FE-07. */
@Component({
  selector: 'app-mi-agenda',
  template: `
    <div class="encabezado"><h1>Mi agenda</h1></div>
    <div class="tarjeta">
      <p>
        Hola, <strong>{{ auth.sesion()?.nombreCompleto }}</strong>.
        Aquí verás tus citas del día y, desde cada cita asignada, la ficha demostrativa del paciente.
      </p>
      <p class="nota-demo" role="note">
        En construcción (FE-07): esta vista consumirá <code>GET /api/medicos/me/agenda</code>.
        Mientras tanto no se muestran datos para no presentar información incompleta.
      </p>
    </div>
  `,
  styles: `.tarjeta { padding: 1.25rem 1.5rem; max-width: 46rem; }`,
})
export class MiAgendaComponent {
  protected readonly auth = inject(AuthService);
}
