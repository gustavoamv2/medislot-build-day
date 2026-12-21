import { Component, computed, inject, signal } from '@angular/core';
import { rxResource, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, map } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import type { CitaBusqueda } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { NO_DISPONIBLE } from '../../core/clinica';
import { etiquetaEstado } from '../../core/estados';
import { fechaEnZona, fechaHora } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';

export const ESPERA_BUSQUEDA_MS = 300;
const MINIMO = 2;
const TAMANO = 20;

/**
 * Buscador de pacientes (FE-11). Muestra lo que el servidor entrega para la sesión:
 * el alcance (centros de la secretaría, citas propias del médico) lo decide el backend.
 */
@Component({
  selector: 'app-buscar-pacientes',
  imports: [RouterLink, AvisoErrorComponent],
  templateUrl: './buscar.component.html',
  styleUrls: ['./pacientes.css', './buscar.component.css'],
})
export class BuscarPacientesComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly sesion = inject(SesionService);

  protected readonly texto = signal('');
  /** Término ya estable: se consulta cuando dejas de escribir. */
  private readonly termino = toSignal(
    toObservable(this.texto).pipe(
      map((t) => t.trim()), debounceTime(ESPERA_BUSQUEDA_MS), distinctUntilChanged(),
    ),
    { initialValue: '' },
  );
  /** La página pertenece a un término: otra búsqueda vuelve a la primera sin pedir la anterior. */
  private readonly paginaDe = signal({ q: '', n: 1 });
  protected readonly pagina = computed(() => (this.paginaDe().q === this.termino() ? this.paginaDe().n : 1));
  protected readonly minimo = MINIMO;

  protected readonly busqueda = rxResource({
    // Sin fechas: la búsqueda cubre toda la agenda autorizada del centro elegido. rxResource cancela la anterior.
    request: () => {
      const centroId = this.sesion.centroId();
      return this.termino().length >= MINIMO && centroId ? { q: this.termino(), centroId, pagina: this.pagina() } : undefined;
    },
    loader: ({ request }) => this.api.buscarCitas(request!.q, request!.centroId, request!.pagina, TAMANO),
  });

  protected readonly error = computed(() => {
    const e = this.busqueda.error();
    return e ? describirError(e) : null;
  });
  protected readonly paginas = computed(() => {
    const r = this.busqueda.value();
    return r ? Math.max(1, Math.ceil(r.total / r.tamanoPagina)) : 1;
  });
  protected readonly etiquetaEstado = etiquetaEstado;
  private readonly zona = computed(() => this.sesion.reloj()?.zona ?? 'America/Santiago');

  /** Término consultado, para el aviso «sin resultados». */
  protected readonly consultado = this.termino;

  protected escribir(evento: Event): void {
    this.texto.set((evento.target as HTMLInputElement).value);
  }

  protected irA(pagina: number): void {
    this.paginaDe.set({ q: this.termino(), n: pagina });
  }

  protected cuando(r: CitaBusqueda): string {
    return fechaHora(r.inicio, this.zona());
  }

  protected nombre(valor: string | null): string {
    return valor ?? NO_DISPONIBLE;
  }

  /** Secretaría: la cita en su agenda. Médico: el detalle de su cita y su atención. */
  protected enlace(r: CitaBusqueda): { ruta: string[]; params: Record<string, string> } {
    const fecha = fechaEnZona(r.inicio, this.zona());
    return this.auth.sesion()?.rol === 'medico'
      ? { ruta: ['/mi-agenda/citas', r.id, 'atencion'], params: { fecha } }
      : { ruta: ['/agenda'], params: { fecha, centro: r.centro.id, cita: r.id } };
  }
}
