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
import { ConfirmarComponent, type DatosConfirmar } from '../../core/confirmar.component';
import { ACCIONES_CITA, type AccionCita, etiquetaEstado } from '../../core/estados';
import { fechaCorta, horaEnZona } from '../../core/fechas';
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
  private intencion = { huella: '', clave: '' };

  /** Solo la operación de la cita visible; una respuesta tardía de otra no se mezcla. */
  protected readonly operacion = computed(() => {
    const op = this.ultima();
    return op?.citaId === this.citaId() ? op : null;
  });
  protected readonly enviando = computed(() => this.operacion()?.fase === 'enviando');
  protected readonly acciones = computed(() =>
    ACCIONES_CITA.filter((a) => this.cita().accionesPermitidas.includes(a.destino)),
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

  protected pedir(accion: AccionCita): void {
    if (!accion.confirmacion) {
      this.enviar(accion.destino);
      return;
    }
    const { id, pacienteId } = this.cita();
    const datos: DatosConfirmar = {
      titulo: `¿${accion.texto}?`,
      texto: `${id}, paciente ${pacienteId}, ${this.horario()}. ${accion.confirmacion}`,
      accion: accion.texto,
    };
    this.dialogo
      .open<boolean>(ConfirmarComponent, {
        data: datos,
        role: 'alertdialog',
        ariaLabelledBy: 'confirmar-titulo',
        autoFocus: '.volver',
        width: '28rem',
        maxWidth: 'calc(100vw - 2rem)',
      })
      .closed.subscribe((confirmado) => {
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
      .transicionar(id, { destino, version }, usuario.id, this.clave(id, destino, version, usuario.id))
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

  /** Misma intención, misma clave: reintentar no puede ejecutar la operación dos veces. */
  private clave(...partes: (string | number)[]): string {
    const huella = partes.join('|');
    if (this.intencion.huella !== huella) this.intencion = { huella, clave: crypto.randomUUID() };
    return this.intencion.clave;
  }

  private enfocarTitulo(): void {
    this.titulo().nativeElement.focus();
  }
}
