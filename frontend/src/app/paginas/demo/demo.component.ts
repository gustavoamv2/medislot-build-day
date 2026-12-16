import { Dialog } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import type { Observable } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { describirError, type ErrorVisible } from '../../api/errores';
import type { Escenario, EscenarioResult, Reloj } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ClaveIntencion } from '../../core/clave-intencion';
import { abrirConfirmacion } from '../../core/confirmar.component';
import { fechaHora } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';

const AVISO_DATOS = 'Se pierden los cambios hechos en la demo y se restauran los datos originales.';

@Component({
  selector: 'app-demo',
  imports: [AvisoErrorComponent],
  templateUrl: './demo.component.html',
  styleUrl: './demo.component.css',
})
export class DemoComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly dialogo = inject(Dialog);
  private readonly router = inject(Router);
  private readonly intencion = new ClaveIntencion();

  protected readonly escenarios = rxResource({ loader: () => this.api.escenarios() });
  protected readonly error = computed(() => {
    const e = this.escenarios.error();
    return e ? describirError(e) : null;
  });
  protected readonly enviando = signal(false);
  protected readonly fallo = signal<{ error: ErrorVisible; reintentar: () => void } | null>(null);
  protected readonly resultado = signal<{ texto: string; ruta?: string } | null>(null);

  protected readonly ahora = computed(() => {
    const reloj = this.sesion.reloj();
    return reloj && fechaHora(reloj.ahora, reloj.zona);
  });
  protected readonly avances = [
    { minutos: 30, texto: 'Adelantar 30 min' },
    { minutos: 60, texto: 'Adelantar 1 h' },
    { minutos: 24 * 60, texto: 'Adelantar 1 día' },
  ];

  protected momento(instante: string): string {
    return fechaHora(instante, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  protected preparar(e: Escenario): void {
    abrirConfirmacion(this.dialogo, {
      titulo: `¿Preparar ${e.id}?`,
      texto: `${AVISO_DATOS} La hora pasará a ${this.momento(e.reloj)}.`,
      accion: 'Preparar escenario',
    }).subscribe((si) => {
      if (!si) return;
      this.ejecutar(
        ['escenario', e.id],
        (actor, clave) => this.api.prepararEscenario(e.id, actor, clave),
        (r) => this.adoptar(r, `${e.id} está listo. ${e.descripcion}`),
      );
    });
  }

  protected reiniciar(): void {
    abrirConfirmacion(this.dialogo, {
      titulo: '¿Reiniciar los datos?', texto: AVISO_DATOS, accion: 'Reiniciar',
    }).subscribe((si) => {
      if (!si) return;
      this.ejecutar(
        ['reiniciar'],
        (actor, clave) => this.api.reiniciarDemo(actor, clave),
        (r) => this.adoptar(r, 'Los datos volvieron a su estado original.'),
      );
    });
  }

  /** La hora nueva la fija el servidor; aquí solo se pide. */
  protected adelantar(minutos: number): void {
    const reloj = this.sesion.reloj();
    if (!reloj) return;
    const destino = new Date(Date.parse(reloj.ahora) + minutos * 60_000).toISOString();
    this.ejecutar(
      ['reloj', destino],
      (actor, clave) => this.api.moverReloj(destino, actor, clave),
      (nuevo: Reloj) => {
        this.sesion.recibirReloj(nuevo);
        this.resultado.set({ texto: `La hora simulada es ${this.momento(nuevo.ahora)}.` });
      },
    );
  }

  protected abrir(ruta: string): void {
    void this.router.navigateByUrl(ruta);
  }

  private adoptar({ reloj, rutaSugerida, casoId }: EscenarioResult, texto: string): void {
    this.sesion.recibirReloj(reloj);
    this.sesion.elegirFecha(null);
    this.resultado.set({ texto, ruta: casoId ? rutaSugerida : undefined });
  }

  private ejecutar<T>(
    partes: string[], pedir: (actor: string, clave: string) => Observable<T>, listo: (respuesta: T) => void,
  ): void {
    const actor = this.sesion.usuario()?.id;
    if (!actor || this.enviando()) return;
    this.enviando.set(true);
    this.fallo.set(null);
    this.resultado.set(null);
    pedir(actor, this.intencion.para(...partes, actor)).subscribe({
      next: (respuesta) => {
        this.intencion.olvidar();
        this.enviando.set(false);
        listo(respuesta);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.fallo.set({ error: describirError(e), reintentar: () => this.ejecutar(partes, pedir, listo) });
      },
    });
  }
}
