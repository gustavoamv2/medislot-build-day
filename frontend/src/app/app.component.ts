import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, skip } from 'rxjs';
import { environment } from '../environments/environment';
import { AvisoErrorComponent } from './core/aviso-error.component';
import { fechaLarga, horaEnZona } from './core/fechas';
import { IconoComponent, type NombreIcono } from './core/icono.component';
import { SesionService } from './core/sesion.service';

const ENLACES: { ruta: string; texto: string; icono: NombreIcono; soloDemo: boolean }[] = [
  { ruta: '/agenda', texto: 'Agenda', icono: 'agenda', soloDemo: false },
  { ruta: '/espera', texto: 'Lista de espera', icono: 'espera', soloDemo: false },
  { ruta: '/cupos', texto: 'Cupos liberados', icono: 'cupo', soloDemo: false },
  { ruta: '/recordatorios', texto: 'Recordatorios', icono: 'recordatorio', soloDemo: false },
  { ruta: '/panel', texto: 'Panel de jefatura', icono: 'indicadores', soloDemo: false },
  { ruta: '/demo', texto: 'Escenarios demo', icono: 'demo', soloDemo: true },
];

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AvisoErrorComponent, IconoComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  protected readonly sesion = inject(SesionService);
  protected readonly conMocks = environment.mocks;
  protected readonly modoDemo = computed(() => this.sesion.reloj()?.modoDemo ?? false);
  protected readonly enlaces = computed(() => ENLACES.filter((e) => !e.soloDemo || this.modoDemo()));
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
    const router = inject(Router);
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
    this.sesion.iniciar();
  }

  protected valor(evento: Event): string {
    return (evento.target as HTMLSelectElement).value;
  }
}
