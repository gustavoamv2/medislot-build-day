import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Dialog } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { type ErrorVisible, describirError } from '../../api/errores';
import { type EstadoAtencion, LIMITES_ATENCION, type RegistroAtencion } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ClaveIntencion } from '../../core/clave-intencion';
import { describirActor, nombrePaciente, texto } from '../../core/clinica';
import { abrirConfirmacion } from '../../core/confirmar.component';
import { etiquetaEstado } from '../../core/estados';
import { fechaHora } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';

type Campo = keyof typeof LIMITES_ATENCION;
const CAMPOS: { id: Campo; etiqueta: string; obligatorio: boolean; ayuda: string }[] = [
  { id: 'motivo', etiqueta: 'Motivo de consulta', obligatorio: true, ayuda: 'Por qué consulta el paciente.' },
  { id: 'hallazgos', etiqueta: 'Hallazgos', obligatorio: true, ayuda: 'Lo observado en la visita.' },
  { id: 'resultado', etiqueta: 'Resultado de la visita', obligatorio: true, ayuda: 'Conclusión e indicaciones.' },
  { id: 'observaciones', etiqueta: 'Observaciones adicionales', obligatorio: false, ayuda: 'Opcional.' },
];

/**
 * Registro y cierre de la atención (FE-09, propuesta BE-11). El servidor guarda una sola nota final
 * y deja la cita atendida en la misma operación; aquí no hay borradores ni edición posterior.
 */
@Component({
  selector: 'app-atencion',
  imports: [RouterLink, AvisoErrorComponent],
  templateUrl: './atencion.component.html',
  styleUrl: './atencion.component.css',
})
export class AtencionComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly sesion = inject(SesionService);
  private readonly dialogo = inject(Dialog);
  private readonly anunciador = inject(LiveAnnouncer);
  private readonly clave = new ClaveIntencion();

  /** Código de la cita, desde /mi-agenda/citas/:id/atencion. */
  readonly id = input('');
  /** Día de la cita (?fecha=), para leer su especialidad y centro en la agenda del médico (FE-12). */
  readonly fecha = input<string>();

  protected readonly campos = CAMPOS;
  protected readonly limites = LIMITES_ATENCION;
  protected readonly valores = signal<Record<Campo, string>>({ motivo: '', hallazgos: '', resultado: '', observaciones: '' });
  protected readonly intentado = signal(false);
  protected readonly enviando = signal(false);
  protected readonly errorEnvio = signal<{ error: ErrorVisible; reintentable: boolean } | null>(null);
  protected readonly confirmado = signal(false);

  protected readonly estado = rxResource({
    request: () => this.id() || undefined,
    loader: ({ request }) => this.api.estadoAtencion(request!),
  });
  protected readonly paciente = rxResource({
    request: () => this.estado.value()?.pacienteId,
    loader: ({ request }) => this.api.resumenPaciente(request!),
  });

  /**
   * Especialidad, centro y hora vienen de la cita en la agenda del médico (servidor). Si la cita no está
   * en ese día, los campos dicen «No disponible»: nunca se completan en el componente.
   */
  private readonly agendaDia = rxResource({
    request: () => {
      const fecha = this.fecha() || this.sesion.fecha();
      const centroId = this.sesion.centroId();
      return this.estado.value() && fecha && centroId ? { fecha, centroId } : undefined;
    },
    loader: ({ request }) => this.api.agendaMedico(request!.fecha, request!.centroId),
  });
  protected readonly cita = computed(() => this.agendaDia.value()?.citas.find((c) => c.id === this.id()) ?? null);
  /** v1.3 (BE-13): la atención trae la especialidad de la cita; con v1.2 se lee de la agenda del día. */
  protected readonly especialidad = computed(() =>
    texto(this.estado.value()?.especialidad?.valor ?? this.cita()?.especialidad.valor));
  protected readonly centro = computed(() => {
    const id = this.cita()?.centroId;
    const centros = [...(this.auth.sesion()?.centros ?? []), ...this.sesion.centros()];
    return texto(id ? centros.find((c) => c.id === id)?.nombre : null);
  });
  protected readonly fechaAtencion = computed(() => {
    const c = this.cita();
    return c ? fechaHora(c.inicio, this.sesion.reloj()?.zona ?? 'America/Santiago') : texto(null);
  });

  protected readonly errorCarga = computed(() => {
    const e = this.estado.error();
    return e ? describirError(e) : null;
  });
  protected readonly nombre = computed(() => nombrePaciente(this.paciente.value()));
  /** Con nota, el profesional que la firmó en el servidor; si no, quien tiene la sesión (el médico de la cita). */
  protected readonly medico = computed(() =>
    this.estado.value()?.atencion?.profesionalNombre ?? this.cita()?.profesional?.nombreCompleto
      ?? this.auth.sesion()?.nombreCompleto ?? texto(null));
  protected readonly faltan = computed(() =>
    CAMPOS.filter((c) => c.obligatorio && !this.valores()[c.id].trim()).map((c) => c.id),
  );
  protected readonly etiquetaEstado = etiquetaEstado;

  protected readonly describirActor = describirActor;

  protected registradaEn(e: EstadoAtencion): string {
    return e.atencion ? fechaHora(e.atencion.registradaEn, this.sesion.reloj()?.zona ?? 'America/Santiago') : '';
  }

  protected escribir(campo: Campo, evento: Event): void {
    const valor = (evento.target as HTMLTextAreaElement).value;
    this.valores.update((v) => ({ ...v, [campo]: valor }));
  }

  protected invalido(campo: Campo): boolean {
    return this.intentado() && this.faltan().includes(campo);
  }

  protected guardar(): void {
    this.intentado.set(true);
    const estado = this.estado.value();
    if (this.faltan().length || !estado?.puedeRegistrar || this.enviando()) return;
    abrirConfirmacion(this.dialogo, {
      titulo: '¿Finalizar la atención?',
      texto: 'Se guardará la nota y la cita quedará como atendida. Después no se podrá editar.',
      accion: 'Guardar y finalizar',
    }).pipe(filter(Boolean)).subscribe(() => this.enviar(estado));
  }

  protected reintentar(): void {
    const estado = this.estado.value();
    if (estado) this.enviar(estado);
  }

  private enviar(estado: EstadoAtencion): void {
    const v = this.valores();
    const cuerpo: RegistroAtencion = {
      version: estado.version, motivo: v.motivo.trim(), hallazgos: v.hallazgos.trim(),
      resultado: v.resultado.trim(), observaciones: v.observaciones.trim() || null,
    };
    // Mismo contenido, misma clave: un reintento tras perder la respuesta no crea otra nota.
    const clave = this.clave.para(estado.citaId, JSON.stringify(cuerpo));
    this.enviando.set(true);
    this.errorEnvio.set(null);
    this.api.registrarAtencion(estado.citaId, cuerpo, this.auth.sesion()?.usuarioId ?? '', clave).subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.clave.olvidar();
        this.estado.set(r);
        this.confirmado.set(true);
        void this.anunciador.announce('Atención registrada. La cita quedó como atendida.');
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        const conflicto = e instanceof HttpErrorResponse && e.status === 409;
        this.errorEnvio.set({ error: describirError(e), reintentable: !conflicto && !(e instanceof HttpErrorResponse && e.status === 400) });
        if (conflicto) this.estado.reload();
      },
    });
  }
}
