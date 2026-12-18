import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, computed, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, skip } from 'rxjs';
import { environment } from '../environments/environment';
import { AuthService, ETIQUETA_ROL, enlacesPara, enlacesSinAutenticacion } from './core/auth.service';
import { AvisoErrorComponent } from './core/aviso-error.component';
import { fechaLarga, horaEnZona } from './core/fechas';
import { IconoComponent } from './core/icono.component';
import { SesionService } from './core/sesion.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AvisoErrorComponent, IconoComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  protected readonly sesion = inject(SesionService);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly etiquetaRol = ETIQUETA_ROL;
  protected readonly conMocks = environment.mocks;
  protected readonly modoDemo = computed(() => this.sesion.reloj()?.modoDemo ?? false);
  protected readonly enlaces = computed(() => {
    const sesion = this.auth.sesion();
    return sesion ? enlacesPara(sesion.rol, sesion.permisos) : enlacesSinAutenticacion(this.modoDemo());
  });
  /** Con sesión o en el modo sin autenticación se muestra la aplicación completa. */
  protected readonly conAplicacion = computed(() =>
    ['con-sesion', 'sin-autenticacion'].includes(this.auth.estado()),
  );
  protected readonly hora = computed(() => {
    const reloj = this.sesion.reloj();
    return reloj && horaEnZona(reloj.ahora, reloj.zona);
  });
  protected readonly fecha = computed(() => {
    const fecha = this.sesion.fechaHoy();
    return fecha && fechaLarga(fecha);
  });

  constructor() {
    const anunciador = inject(LiveAnnouncer);
    const router = this.router;
    let anterior: string | undefined;
    router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        skip(1), // La carga inicial ya la anuncia el navegador.
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const titulo = router.routerState.snapshot.root.firstChild?.title;
        if (titulo && titulo !== anterior) void anunciador.announce(titulo);
        anterior = titulo;
      });
    // La sesión del servidor decide quién actúa; al cerrarla no queda nada de la anterior en pantalla.
    effect(() => {
      const estado = this.auth.estado();
      untracked(() => {
        if (estado === 'con-sesion') this.sesion.iniciar(this.auth.sesion());
        else if (estado === 'sin-autenticacion') this.sesion.iniciar();
        else if (estado === 'sin-sesion') this.sesion.detener();
      });
    });
    this.auth.comprobar();
  }

  protected reintentar(): void {
    this.sesion.iniciar(this.auth.sesion());
  }

  protected salir(): void {
    this.auth.salir().subscribe(() => void this.router.navigateByUrl('/login'));
  }

  protected valor(evento: Event): string {
    return (evento.target as HTMLSelectElement).value;
  }
}
