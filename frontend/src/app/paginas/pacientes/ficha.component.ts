import { Component, ElementRef, computed, inject, input, signal, viewChildren } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { nombrePaciente, texto } from '../../core/clinica';
import { fechaCorta } from '../../core/fechas';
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
  private readonly botones = viewChildren<ElementRef<HTMLButtonElement>>('pestana');

  readonly id = input('');

  protected readonly pestanas = PESTANAS;
  protected readonly activa = signal<Pestana>('resumen');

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

  protected fecha(valor: string | null): string {
    return valor ? fechaCorta(valor) : texto(null);
  }

  protected elegir(id: Pestana): void {
    this.activa.set(id);
  }

  /** Patrón de pestañas WAI-ARIA: flechas, Inicio y Fin, con activación automática. */
  protected teclado(evento: KeyboardEvent, indice: number): void {
    const total = PESTANAS.length;
    const destino = { ArrowRight: indice + 1, ArrowLeft: indice - 1 + total, Home: 0, End: total - 1 }[evento.key];
    if (destino === undefined) return;
    evento.preventDefault();
    const siguiente = destino % total;
    this.activa.set(PESTANAS[siguiente].id);
    this.botones()[siguiente]?.nativeElement.focus();
  }
}
