import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService, inicioPara } from '../../core/auth.service';
import { IconoComponent } from '../../core/icono.component';

/** Solo se vuelve a direcciones internas de MediSlot: nunca a otro sitio ni al propio inicio de sesión. */
export function destinoSeguro(volver: string | undefined): string | null {
  if (!volver || !volver.startsWith('/') || volver.startsWith('//') || volver.startsWith('/\\')) return null;
  return volver.startsWith('/login') ? null : volver;
}

@Component({
  selector: 'app-login',
  imports: [IconoComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly prueba = environment.accesoPrueba;

  /** Sección que pidió la persona antes de ingresar (?volver=). */
  readonly volver = input<string>();

  protected readonly usuario = signal('');
  protected readonly contrasena = signal('');
  protected readonly enviando = signal(false);
  protected readonly faltan = signal(false);

  protected escribir(campo: 'usuario' | 'contrasena', evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    (campo === 'usuario' ? this.usuario : this.contrasena).set(valor);
  }

  protected ingresar(evento: Event): void {
    evento.preventDefault();
    if (this.enviando()) return;
    const usuario = this.usuario().trim();
    const contrasena = this.contrasena();
    this.faltan.set(!usuario || !contrasena);
    if (this.faltan()) return;
    this.enviando.set(true);
    this.auth.entrar({ usuario, contrasena }).subscribe((ok) => {
      this.enviando.set(false);
      // La contraseña no se conserva: ni en memoria del formulario ni en el navegador.
      this.contrasena.set('');
      if (ok) void this.router.navigateByUrl(destinoSeguro(this.volver()) ?? inicioPara(this.auth.rol()!));
    });
  }
}
