import { Component, ElementRef, computed, inject, input, signal, viewChildren } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { describirActor, nombrePaciente, texto } from '../../core/clinica';
import { fechaCorta, fechaEnZona, fechaHora } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';
import { HistorialOriginalComponent } from './historial-original.component';

type Pestana = 'resumen' | 'atenciones' | 'asistencia' | 'antecedentes';
const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'resumen', texto: 'Resumen' },
  { id: 'atenciones', texto: 'Atenciones clínicas (simuladas)' },
  { id: 'asistencia', texto: 'Asistencia (original)' },
  { id: 'antecedentes', texto: 'Antecedentes y resultados' },
];

/**
 * Ficha clínica DEMOSTRATIVA (solo médico con relación asistencial; el servidor la audita).
 * La información clínica es sintética; la asistencia viene del historial original y se muestra aparte.
 */
@Component({
  selector: 'app-ficha',
  imports: [RouterLink, AvisoErrorComponent, HistorialOriginalComponent],
  templateUrl: './ficha.component.html',
  styleUrls: ['./pacientes.css', './ficha.component.css'],
})
export class FichaComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly botones = viewChildren<ElementRef<HTMLButtonElement>>('pestana');

  readonly id = input('');
  /** Pestaña inicial desde ?pestana= (por ejemplo, "Ver antecedentes" desde el registro de atención). */
  readonly pestana = input<string>();

  protected readonly pestanas = PESTANAS;
  private readonly elegida = signal<Pestana | null>(null);
  protected readonly activa = computed<Pestana>(() =>
    this.elegida() ?? PESTANAS.find((p) => p.id === this.pestana())?.id ?? 'resumen',
  );

  protected readonly ficha = rxResource({
    request: () => this.id() || undefined,
    loader: ({ request }) => this.api.ficha(request!),
  });
  /** Se pide solo al abrir la pestaña: es otra fuente (original), no parte de la ficha simulada. */
  protected readonly historial = rxResource({
    request: () => (this.activa() === 'asistencia' && this.id()) || undefined,
    loader: ({ request }) => this.api.asistencias(request!),
  });

  protected readonly error = computed(() => {
    const e = this.ficha.error();
    return e ? describirError(e) : null;
  });
  protected readonly errorHistorial = computed(() => {
    const e = this.historial.error();
    return e ? describirError(e) : null;
  });
  protected readonly nombre = computed(() => nombrePaciente(this.ficha.value()?.paciente));
  protected readonly fechaCorta = fechaCorta;
  protected readonly texto = texto;
  protected readonly describirActor = describirActor;

  /** Día de la visita, para que la nota abra con los datos de su cita. */
  protected fechaDe(instante: string): string {
    return fechaEnZona(instante, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  protected fechaHoraNota(instante: string): string {
    return fechaHora(instante, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  protected fecha(valor: string | null): string {
    return valor ? fechaCorta(valor) : texto(null);
  }

  protected elegir(id: Pestana): void {
    this.elegida.set(id);
  }

  /** Patrón de pestañas WAI-ARIA: flechas, Inicio y Fin, con activación automática. */
  protected teclado(evento: KeyboardEvent, indice: number): void {
    const total = PESTANAS.length;
    const destino = { ArrowRight: indice + 1, ArrowLeft: indice - 1 + total, Home: 0, End: total - 1 }[evento.key];
    if (destino === undefined) return;
    evento.preventDefault();
    const siguiente = destino % total;
    this.elegida.set(PESTANAS[siguiente].id);
    this.botones()[siguiente]?.nativeElement.focus();
  }
}
