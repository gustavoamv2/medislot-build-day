import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ESTADOS_CITA } from '../../core/estados';
import { duracion, sumarDias } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';
import { TablaOfertasComponent } from '../../core/tabla-ofertas.component';

const SIN_DATOS = 'Sin datos';
const numero = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

@Component({
  selector: 'app-panel',
  imports: [AvisoErrorComponent, TablaOfertasComponent],
  templateUrl: './panel.component.html',
  styleUrl: './panel.component.css',
})
export class PanelComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);

  private readonly desdeElegido = signal<string | null>(null);
  private readonly hastaElegido = signal<string | null>(null);
  protected readonly desde = computed(() => this.desdeElegido() ?? this.sesion.fechaHoy() ?? '');
  protected readonly hasta = computed(() => this.hastaElegido() ?? (this.desde() && sumarDias(this.desde(), 6)));

  protected readonly periodoInvalido = computed(() => this.desde() > this.hasta());

  protected readonly datos = rxResource({
    request: () => {
      const [desde, hasta, centroId] = [this.desde(), this.hasta(), this.sesion.centroId()];
      return desde && centroId && !this.periodoInvalido() ? { desde, hasta, centroId } : undefined;
    },
    loader: ({ request }) =>
      forkJoin({ reporte: this.api.reporte(request!), ofertas: this.api.historialOfertas(request!) }),
  });
  protected readonly error = computed(() => {
    const e = this.datos.error();
    return e ? describirError(e) : null;
  });

  protected readonly indicadores = computed(() => {
    const r = this.datos.value()?.reporte;
    if (!r) return [];
    return [
      { id: 'liberados', nombre: 'Cupos liberados', valor: numero.format(r.liberados) },
      { id: 'recuperados', nombre: 'Cupos recuperados', valor: numero.format(r.recuperados) },
      { id: 'horas', nombre: 'Horas recuperadas', valor: `${numero.format(r.horasRecuperadas)} h` },
      { id: 'tiempo', nombre: 'Tiempo promedio hasta recuperar', valor: this.minutos(r.tiempoPromedioRecuperacionMin) },
      { id: 'ofertas', nombre: 'Ofertas por cupo recuperado', valor: this.promedio(r.ofertasPromedioPorRecuperacion) },
      { id: 'vencidos', nombre: 'Cupos perdidos', valor: numero.format(r.cuposVencidos) },
      { id: 'tardias', nombre: 'Cancelaciones tardías', valor: numero.format(r.cancelacionesTardias) },
    ];
  });
  protected readonly citas = computed(() => {
    const totales = this.datos.value()?.reporte.citasPorEstado;
    return totales ? ESTADOS_CITA.map((e) => ({ ...e, total: totales[e.codigo] })) : [];
  });
  protected readonly maximoCitas = computed(() => Math.max(1, ...this.citas().map((c) => c.total)));
  protected readonly maximoLiberados = computed(() =>
    Math.max(1, ...(this.datos.value()?.reporte.recuperacionPorEspecialidad ?? []).map((e) => e.liberados)),
  );

  protected cambiar(campo: 'desde' | 'hasta', evento: Event): void {
    const { value } = evento.target as HTMLInputElement;
    if (!value) return;
    // Al fijar un extremo se congela el otro, para que no se mueva solo.
    this.desdeElegido.set(campo === 'desde' ? value : this.desde());
    this.hastaElegido.set(campo === 'hasta' ? value : this.hasta());
  }

  protected tasa(valor: number | null): string {
    return valor === null ? SIN_DATOS : `${numero.format(valor)} %`;
  }

  private minutos(valor: number | null): string {
    return valor === null ? SIN_DATOS : duracion(Math.round(valor));
  }

  private promedio(valor: number | null): string {
    return valor === null ? SIN_DATOS : numero.format(valor);
  }
}
