import { Dialog } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError, type ErrorVisible } from '../../api/errores';
import type { Cita, EstadoCita, TransicionResponse } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ClaveIntencion } from '../../core/clave-intencion';
import { describirActor, describirOrigen, nombrePaciente, nombreProfesional } from '../../core/clinica';
import { abrirConfirmacion } from '../../core/confirmar.component';
import { ACCIONES_CITA, ACCIONES_SECRETARIA, type AccionCita, etiquetaEstado } from '../../core/estados';
import { fechaCorta, fechaHora, horaEnZona } from '../../core/fechas';
import { AuthService } from '../../core/auth.service';
import { SesionService } from '../../core/sesion.service';
import { aliasVisible } from './grilla';

interface Operacion {
  citaId: string;
  destino: EstadoCita;
  fase: 'enviando' | 'lista' | 'error';
  respuesta?: TransicionResponse;
  error?: ErrorVisible;
  conflicto?: boolean;
}

@Component({
  selector: 'app-panel-cita',
  imports: [RouterLink, AvisoErrorComponent],
  templateUrl: './panel-cita.component.html',
  styleUrl: './panel-cita.component.css',
})
export class PanelCitaComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly auth = inject(AuthService);
  private readonly dialogo = inject(Dialog);
  private readonly titulo = viewChild.required<ElementRef<HTMLElement>>('titulo');
  private destruido = false;

  readonly cita = input.required<Cita>();
  readonly cambiada = output<Cita>();
  /** El servidor rechazó por estado o versión: lo que hay en pantalla puede estar atrasado. */
  readonly conflicto = output();
  readonly cerrar = output();

  private readonly citaId = computed(() => this.cita().id);
  private readonly ultima = signal<Operacion | null>(null);
  private readonly intencion = new ClaveIntencion();

  /** Solo la operación de la cita visible; una respuesta tardía de otra no se mezcla. */
  protected readonly operacion = computed(() => {
    const op = this.ultima();
    return op?.citaId === this.citaId() ? op : null;
  });
  protected readonly enviando = computed(() => this.operacion()?.fase === 'enviando');
  protected readonly acciones = computed(() =>
    ACCIONES_CITA.filter((a) => this.cita().accionesPermitidas.includes(a.destino) && this.ofrece(a.destino)),
  );
  /** Llegó: el siguiente paso lo da el médico al registrar y finalizar la atención. */
  protected readonly esperaMedico = computed(() =>
    this.cita().estado === 'llego' && !this.ofrece('atendida'),
  );
  protected readonly alias = computed(() => aliasVisible(this.cita().especialidad));
  protected readonly horario = computed(() => {
    const zona = this.sesion.reloj()?.zona ?? 'America/Santiago';
    return `${horaEnZona(this.cita().inicio, zona)} a ${horaEnZona(this.cita().fin, zona)}`;
  });
  protected readonly tipoConsulta = computed(() => {
    const codigo = this.cita().tipoConsultaCodigo;
    return this.sesion.catalogos()?.tiposConsulta.find((t) => t.codigo === codigo)?.valor ?? codigo;
  });
  /** Solo en modo clínico el servidor envía identidad y origen; en v1.0.1 se mantiene la vista anterior. */
  protected readonly clinica = computed(() => {
    const cita = this.cita();
    if (cita.paciente === undefined) return null;
    return {
      paciente: nombrePaciente(cita.paciente),
      medico: nombreProfesional(cita.profesional),
      ...describirOrigen(cita.origen, this.sesion.reloj()?.zona ?? 'America/Santiago'),
    };
  });
  /**
   * BE-20: eventos persistidos, en el orden del servidor (sigue la secuencia de transiciones, no el reloj).
   * null = el servidor no envía historial (legacy); [] = sin eventos en MediSlot, que no es lo mismo que «sin historia».
   */
  protected readonly historial = computed(() => {
    const eventos = this.cita().historialEstados;
    if (!eventos) return null;
    const zona = this.sesion.reloj()?.zona ?? 'America/Santiago';
    return eventos.map((e) => ({
      id: e.id,
      cuando: fechaHora(e.ocurridaEn, zona),
      cambio: e.desde === 'creada' ? etiquetaEstado(e.hacia) : `${etiquetaEstado(e.desde)} → ${etiquetaEstado(e.hacia)}`,
      actor: describirActor(e.actor),
    }));
  });
  protected readonly fechasRiesgo = computed(() =>
    this.cita().riesgoInasistencia.fechas.map(fechaCorta).join(', '),
  );
  protected readonly etiquetaEstado = etiquetaEstado;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruido = true));
    effect(() => {
      this.citaId();
      this.enfocarTitulo();
    });
  }

  /** Una acción sin texto ni botón aquí no se puede pedir: no hay selector libre de estados. */
  private ofrece(destino: EstadoCita): boolean {
    // Modo clínico: el rol viene de la sesión con cookie; el legado lo trae en el usuario elegido.
    const rol = this.auth.sesion()?.rol ?? this.sesion.usuario()?.rol;
    return rol !== 'secretaria' || ACCIONES_SECRETARIA.includes(destino);
  }

  protected pedir(accion: AccionCita): void {
    if (!accion.confirmacion) {
      this.enviar(accion.destino);
      return;
    }
    const { id, pacienteId } = this.cita();
    abrirConfirmacion(this.dialogo, {
      titulo: `¿${accion.texto}?`,
      texto: `${id}, paciente ${pacienteId}, ${this.horario()}. ${accion.confirmacion}`,
      accion: accion.texto,
    }).subscribe((confirmado) => {
      if (confirmado && !this.destruido) this.enviar(accion.destino);
    });
  }

  protected enviar(destino: EstadoCita): void {
    const usuario = this.sesion.usuario();
    if (!usuario || this.enviando()) return;
    const { id, version } = this.cita();
    const operacion: Operacion = { citaId: id, destino, fase: 'enviando' };
    this.ultima.set(operacion);

    this.api
      .transicionar(id, { destino, version }, usuario.id, this.intencion.para(id, destino, version, usuario.id))
      .subscribe({
        next: (respuesta) => {
          this.terminar(operacion, { fase: 'lista', respuesta });
          if (!this.destruido) this.cambiada.emit(respuesta.cita);
        },
        error: (e: unknown) => {
          const conflicto = e instanceof HttpErrorResponse && e.status === 409;
          this.terminar(operacion, { fase: 'error', error: describirError(e), conflicto });
          if (conflicto && !this.destruido) this.conflicto.emit();
        },
      });
  }

  private terminar(operacion: Operacion, cambios: Partial<Operacion>): void {
    if (this.destruido || this.ultima() !== operacion) return;
    this.ultima.set({ ...operacion, ...cambios });
    if (this.operacion()) this.enfocarTitulo(); // El botón usado pudo desaparecer.
  }

  private enfocarTitulo(): void {
    this.titulo().nativeElement.focus();
  }
}
