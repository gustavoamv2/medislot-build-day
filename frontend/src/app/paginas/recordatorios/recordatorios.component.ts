import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError, type ErrorVisible } from '../../api/errores';
import type { Recordatorio, ResultadoRecordatorio } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ClaveIntencion } from '../../core/clave-intencion';
import { fechaCorta, fechaHora, fechaLarga, horaEnZona } from '../../core/fechas';
import { SelectorDiaComponent } from '../../core/selector-dia.component';
import { SesionService } from '../../core/sesion.service';
import { describirActor } from '../../core/clinica';

interface Fallo {
  citaId: string;
  resultado: ResultadoRecordatorio;
  error: ErrorVisible;
  conflicto: boolean;
}

@Component({
  selector: 'app-recordatorios',
  imports: [AvisoErrorComponent, RouterLink, SelectorDiaComponent],
  templateUrl: './recordatorios.component.html',
  styleUrl: './recordatorios.component.css',
})
export class RecordatoriosComponent {
  protected readonly describirActor = describirActor;
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly intencion = new ClaveIntencion();

  protected readonly lista = rxResource({
    request: () => {
      const fecha = this.sesion.fecha();
      const centroId = this.sesion.centroId();
      return fecha && centroId ? { fecha, centroId } : undefined;
    },
    loader: ({ request }) => this.api.recordatorios(request!.fecha, request!.centroId),
  });
  protected readonly error = computed(() => {
    const e = this.lista.error();
    return e ? describirError(e) : null;
  });
  protected readonly enviando = signal<string | null>(null);
  protected readonly fallo = signal<Fallo | null>(null);
  protected readonly aviso = signal('');

  protected readonly fechaTexto = computed(() => {
    const fecha = this.sesion.fecha();
    return fecha && fechaLarga(fecha);
  });
  private readonly zona = computed(() => this.sesion.reloj()?.zona ?? 'America/Santiago');

  protected hora(r: Recordatorio): string {
    return horaEnZona(r.inicio, this.zona());
  }

  protected momento(instante: string): string {
    return fechaHora(instante, this.zona());
  }

  protected fechas(r: Recordatorio): string {
    return r.riesgoInasistencia.fechas.map(fechaCorta).join(', ');
  }

  protected registrar(citaId: string, resultado: ResultadoRecordatorio): void {
    const actor = this.sesion.usuario()?.id;
    if (!actor || this.enviando()) return;
    this.enviando.set(citaId);
    this.fallo.set(null);
    this.aviso.set('');
    this.api
      .registrarRecordatorio(citaId, resultado, actor, this.intencion.para(citaId, resultado, actor))
      .subscribe({
        next: (registrado) => {
          this.enviando.set(null);
          this.aviso.set(`Recordatorio registrado para ${registrado.pacienteId}.`);
          this.lista.update((l) => l?.map((r) => (r.citaId === registrado.citaId ? registrado : r)));
        },
        error: (e: unknown) => {
          const conflicto = e instanceof HttpErrorResponse && e.status === 409;
          this.enviando.set(null);
          this.fallo.set({ citaId, resultado, error: describirError(e), conflicto });
          if (conflicto) this.lista.reload();
        },
      });
  }
}
