import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import type { Cupo } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { etiquetaCupo } from '../../core/estados';
import { duracion, fechaLarga, horaEnZona } from '../../core/fechas';
import { SelectorDiaComponent } from '../../core/selector-dia.component';
import { SesionService } from '../../core/sesion.service';
import { DetalleCupoComponent } from './detalle-cupo.component';

@Component({
  selector: 'app-cupos',
  imports: [AvisoErrorComponent, DetalleCupoComponent, SelectorDiaComponent],
  templateUrl: './cupos.component.html',
  styleUrl: './cupos.component.css',
})
export class CuposComponent {
  private readonly api = inject(ApiService);
  protected readonly sesion = inject(SesionService);

  protected readonly cupos = rxResource({
    request: () => {
      const fecha = this.sesion.fecha();
      const centroId = this.sesion.centroId();
      return fecha && centroId ? { fecha, centroId } : undefined;
    },
    loader: ({ request }) => this.api.cupos(request!.fecha, request!.centroId),
  });
  protected readonly error = computed(() => {
    const e = this.cupos.error();
    return e ? describirError(e) : null;
  });

  private readonly elegido = signal<string | null>(null);
  /** Sin elección se abre el primero que entrega el servidor. */
  protected readonly cupo = computed(() => {
    const cupos = this.cupos.value() ?? [];
    return cupos.find((c) => c.id === this.elegido()) ?? cupos[0] ?? null;
  });

  protected readonly fechaTexto = computed(() => {
    const fecha = this.sesion.fecha();
    return fecha && fechaLarga(fecha);
  });
  protected readonly etiquetaCupo = etiquetaCupo;

  protected elegir(cupo: Cupo): void {
    this.elegido.set(cupo.id);
  }

  protected hora(instante: string): string {
    return horaEnZona(instante, this.sesion.reloj()?.zona ?? 'America/Santiago');
  }

  /** Solo informa; si el cupo sigue vigente lo decide el servidor. */
  protected restante(cupo: Cupo): string {
    const reloj = this.sesion.reloj();
    if (!reloj) return '';
    const minutos = Math.floor((Date.parse(cupo.inicio) - Date.parse(reloj.ahora)) / 60_000);
    return minutos > 0 ? `Faltan ${duracion(minutos)}` : 'Ya comenzó';
  }
}
