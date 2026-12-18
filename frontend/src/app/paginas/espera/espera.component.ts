import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import type { PacienteEnEspera } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { fechaCorta, fechaEnZona } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';

const DIA_MS = 86_400_000;

@Component({
  selector: 'app-espera',
  imports: [RouterLink, AvisoErrorComponent],
  templateUrl: './espera.component.html',
  styleUrl: './espera.component.css',
})
export class EsperaComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);

  protected readonly lista = rxResource({
    request: () => this.sesion.centroId() ?? undefined,
    loader: ({ request }) => this.api.listaEspera(request!),
  });
  /** 404: el servidor aún no publica esta ruta. Se informa sin mostrar datos de reemplazo. */
  protected readonly sinPublicar = computed(() => {
    const e = this.lista.error();
    return e instanceof HttpErrorResponse && e.status === 404;
  });
  protected readonly error = computed(() => {
    const e = this.lista.error();
    return e && !this.sinPublicar() ? describirError(e) : null;
  });

  /** Cuántos esperan por especialidad, en el orden en que aparecen. */
  protected readonly resumen = computed(() => {
    const cuenta = new Map<string, { codigo: string; nombre: string; total: number }>();
    for (const p of this.lista.value()?.pacientes ?? []) {
      const actual = cuenta.get(p.especialidad.codigo);
      if (actual) actual.total++;
      else cuenta.set(p.especialidad.codigo, { codigo: p.especialidad.codigo, nombre: p.especialidad.valor, total: 1 });
    }
    return [...cuenta.values()];
  });

  private readonly especialidadElegida = signal('');
  protected readonly especialidad = computed(() =>
    this.resumen().some((r) => r.codigo === this.especialidadElegida()) ? this.especialidadElegida() : '',
  );

  /** Se filtra sin reordenar: el orden es el del servidor. */
  protected readonly pacientes = computed(() =>
    (this.lista.value()?.pacientes ?? []).filter(
      (p) => !this.especialidad() || p.especialidad.codigo === this.especialidad(),
    ),
  );

  protected readonly fechaCorta = fechaCorta;

  protected elegir(evento: Event): void {
    this.especialidadElegida.set((evento.target as HTMLSelectElement).value);
  }

  protected espera(p: PacienteEnEspera): string {
    const reloj = this.sesion.reloj();
    if (!reloj) return '';
    const hoy = fechaEnZona(reloj.ahora, reloj.zona);
    const dias = Math.round((Date.parse(hoy) - Date.parse(p.fechaIngreso)) / DIA_MS);
    return dias === 1 ? '1 día' : `${dias} días`;
  }
}
