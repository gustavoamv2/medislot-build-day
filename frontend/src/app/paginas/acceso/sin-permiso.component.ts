import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService, ETIQUETA_ROL, inicioPara } from '../../core/auth.service';

/** Vista del 403 de navegación: el perfil no tiene esa sección. */
@Component({
  selector: 'app-sin-permiso',
  imports: [RouterLink],
  template: `
    <div class="encabezado"><h1>Sin permiso</h1></div>
    <div class="tarjeta">
      <p>
        Tu perfil
        @if (rol(); as rol) { de <strong>{{ rol }}</strong> }
        no tiene acceso a esa sección. Si la necesitas, pídelo a la jefatura del centro.
      </p>
      <p><a [routerLink]="inicio()">Volver a mi inicio</a></p>
    </div>
  `,
  styles: `.tarjeta { padding: 1.25rem 1.5rem; max-width: 40rem; }`,
})
export class SinPermisoComponent {
  private readonly auth = inject(AuthService);
  protected readonly rol = computed(() => {
    const rol = this.auth.rol();
    return rol && ETIQUETA_ROL[rol].toLowerCase();
  });
  protected readonly inicio = computed(() => {
    const rol = this.auth.rol();
    return rol ? inicioPara(rol) : '/';
  });
}
