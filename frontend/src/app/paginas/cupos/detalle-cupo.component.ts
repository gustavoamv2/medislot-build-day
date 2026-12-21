import { Dialog } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { type Observable, forkJoin } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { describirError, type ErrorVisible } from '../../api/errores';
import type { Cita, Cupo, Oferta, RespuestaOferta, RespuestaOfertaResult } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ClaveIntencion } from '../../core/clave-intencion';
import { abrirConfirmacion } from '../../core/confirmar.component';
import { RESPUESTAS_OFERTA } from '../../core/estados';
import { fechaCorta, fechaHora } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';
import { TablaOfertasComponent } from '../../core/tabla-ofertas.component';
import { describirActor } from '../../core/clinica';

type Operacion =
  | { tipo: 'ofrecer'; pacienteId: string }
  | { tipo: 'responder'; oferta: Oferta; respuesta: RespuestaOferta };

@Component({
  selector: 'app-detalle-cupo',
  imports: [AvisoErrorComponent, RouterLink, TablaOfertasComponent],
  templateUrl: './detalle-cupo.component.html',
  styleUrl: './detalle-cupo.component.css',
})
export class DetalleCupoComponent {
  protected readonly describirActor = describirActor;
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly dialogo = inject(Dialog);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');
  private readonly intencion = new ClaveIntencion();
  private destruido = false;

  readonly cupo = input.required<Cupo>();
  readonly actualizando = input(false);
  /** El cupo cambió o puede estar atrasado: hay que volver a pedir la bandeja. */
  readonly cambio = output();

  private readonly cupoId = computed(() => this.cupo().id);
  protected readonly detalle = rxResource({
    request: () => this.cupoId(),
    loader: ({ request: id }) =>
      forkJoin({ candidatos: this.api.candidatos(id), ofertas: this.api.ofertasDe(id) }),
  });
  protected readonly errorDetalle = computed(() => {
    const e = this.detalle.error();
    return e ? describirError(e) : null;
  });

  protected readonly enviando = signal(false);
  protected readonly resultado = signal<{ texto: string; cita?: Cita } | null>(null);
  protected readonly fallo = signal<{ error: ErrorVisible; operacion: Operacion; conflicto: boolean } | null>(null);
  protected readonly ocupado = computed(
    () => this.enviando() || this.actualizando() || this.detalle.isLoading(),
  );

  protected readonly respuestas = RESPUESTAS_OFERTA;
  protected readonly fechaCorta = fechaCorta;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruido = true));
  }

  protected momento(instante: string): string {
    return fechaHora(instante, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  protected centro(id: string): string {
    return this.sesion.centros().find((c) => c.id === id)?.nombre ?? id;
  }

  protected ofrecer(pacienteId: string): void {
    this.ejecutar({ tipo: 'ofrecer', pacienteId });
  }

  protected responder(oferta: Oferta, { codigo, etiqueta, efecto }: (typeof RESPUESTAS_OFERTA)[number]): void {
    abrirConfirmacion(this.dialogo, {
      titulo: `${oferta.pacienteId}: ${etiqueta.toLowerCase()}`,
      texto: `${efecto} No se puede deshacer.`,
      accion: 'Registrar',
    }).subscribe((confirmado) => {
      if (confirmado && !this.destruido) this.ejecutar({ tipo: 'responder', oferta, respuesta: codigo });
    });
  }

  protected ejecutar(operacion: Operacion): void {
    const actor = this.sesion.usuario()?.id;
    if (!actor || this.enviando()) return;
    this.enviando.set(true);
    this.resultado.set(null);
    this.fallo.set(null);

    this.enviar(operacion, actor).subscribe({
      next: (respuesta) => {
        if (this.destruido) return;
        this.resultado.set(
          'oferta' in respuesta
            ? describirResultado(respuesta)
            : { texto: `Oferta registrada para ${respuesta.pacienteId}. Cuando responda, anótalo aquí.` },
        );
        this.terminar(true);
      },
      error: (e: unknown) => {
        if (this.destruido) return;
        const conflicto = e instanceof HttpErrorResponse && e.status === 409;
        this.fallo.set({ error: describirError(e), operacion, conflicto });
        this.terminar(conflicto);
      },
    });
  }

  private enviar(operacion: Operacion, actor: string): Observable<Oferta | RespuestaOfertaResult> {
    if (operacion.tipo === 'ofrecer') {
      const { pacienteId } = operacion;
      const id = this.cupoId();
      return this.api.ofrecer(id, pacienteId, actor, this.intencion.para('ofrecer', id, pacienteId, actor));
    }
    const { oferta: { id }, respuesta } = operacion;
    return this.api.responderOferta(id, respuesta, actor, this.intencion.para('responder', id, respuesta, actor));
  }

  private terminar(actualizar: boolean): void {
    this.enviando.set(false);
    this.titulo().nativeElement.focus(); // El botón usado pudo desaparecer.
    if (actualizar) {
      this.detalle.reload();
      this.cambio.emit();
    }
  }
}

function describirResultado({ oferta, cupo, siguienteOferta, citaCreada }: RespuestaOfertaResult): {
  texto: string;
  cita?: Cita;
} {
  if (citaCreada) {
    return { texto: `${oferta.pacienteId} tomó el cupo y quedó con la cita ${citaCreada.id}.`, cita: citaCreada };
  }
  if (siguienteOferta) {
    return { texto: `Respuesta registrada. El cupo se ofreció a ${siguienteOferta.pacienteId}.` };
  }
  return {
    texto: cupo.estadoGestion === 'perdido'
      ? 'Respuesta registrada. El cupo se perdió porque su hora ya comenzó.'
      : 'Respuesta registrada. No quedan candidatos para este cupo.',
  };
}
