import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, switchMap, tap } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { describirError, type ErrorVisible } from '../../api/errores';
import type { Cita, FiltrosAgenda } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ESTADOS_CITA, etiquetaEstado } from '../../core/estados';
import { fechaLarga, sumarDias } from '../../core/fechas';
import { SesionService } from '../../core/sesion.service';
import { armarGrilla } from './grilla';
import { PanelCitaComponent } from './panel-cita.component';

type Filtros = Pick<FiltrosAgenda, 'especialidadCodigo' | 'profesionalId' | 'boxId' | 'estado'>;

@Component({
  selector: 'app-agenda',
  imports: [AvisoErrorComponent, PanelCitaComponent],
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.css',
})
export class AgendaComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly injector = inject(Injector);

  private readonly recarga = signal(0);
  /** null sigue al día del servidor. */
  private readonly fechaElegida = signal<string | null>(null);
  private readonly filtrosDe = signal<{ centroId: string | null; valores: Filtros }>({
    centroId: null,
    valores: {},
  });

  protected readonly citas = signal<Cita[] | null>(null);
  protected readonly error = signal<ErrorVisible | null>(null);
  protected readonly cargando = signal(true);
  protected readonly seleccion = signal<Cita | null>(null);

  protected readonly fecha = computed(() => this.fechaElegida() ?? this.sesion.fechaHoy());
  protected readonly esHoy = computed(() => this.fecha() === this.sesion.fechaHoy());
  protected readonly fechaTexto = computed(() => {
    const fecha = this.fecha();
    return fecha && fechaLarga(fecha);
  });

  /** Los filtros pertenecen a un centro: al cambiarlo dejan de aplicar. */
  protected readonly filtros = computed<Filtros>(() => {
    const { centroId, valores } = this.filtrosDe();
    return centroId === this.sesion.centroId() ? valores : {};
  });
  protected readonly hayFiltros = computed(() => Object.values(this.filtros()).some(Boolean));

  protected readonly especialidades = computed(() => this.sesion.catalogos()?.especialidades ?? []);
  protected readonly profesionales = computed(() =>
    (this.sesion.catalogos()?.profesionales ?? [])
      .filter((p) => p.centroId === this.sesion.centroId())
      .map((p) => ({
        id: p.id,
        especialidad: this.especialidades().find((e) => e.codigo === p.especialidadCodigo)?.valor ?? '',
      })),
  );
  protected readonly boxes = computed(() =>
    (this.sesion.catalogos()?.boxes ?? []).filter((b) => b.centroId === this.sesion.centroId()),
  );
  protected readonly estados = ESTADOS_CITA;
  protected readonly etiquetaEstado = etiquetaEstado;

  protected readonly grilla = computed(() =>
    armarGrilla(this.citas() ?? [], this.sesion.reloj()?.zona ?? 'America/Santiago'),
  );
  /** Se cuentan las citas en pantalla para que los totales siempre calcen con la grilla. */
  protected readonly totales = computed(() =>
    ESTADOS_CITA.map((e) => ({
      ...e,
      total: (this.citas() ?? []).filter((c) => c.estado === e.codigo).length,
    })),
  );

  // El reloj se renueva cada 30 s; al ser texto, no se recarga si la consulta es la misma.
  private readonly consulta = computed(() => {
    const fecha = this.fecha();
    const centroId = this.sesion.centroId();
    return fecha && centroId
      ? JSON.stringify({ dia: { fecha, centroId }, filtros: this.filtros(), recarga: this.recarga() })
      : null;
  });

  constructor() {
    let diaAnterior = '';
    toObservable(this.consulta)
      .pipe(
        switchMap((consulta) => {
          if (!consulta) return EMPTY;
          const { dia, filtros } = JSON.parse(consulta) as {
            dia: { fecha: string; centroId: string };
            filtros: Filtros;
          };
          const claveDia = JSON.stringify(dia);
          if (claveDia !== diaAnterior) {
            // Nunca mostrar citas de otro día o centro bajo el encabezado nuevo.
            this.citas.set(null);
            this.seleccion.set(null);
            diaAnterior = claveDia;
          }
          this.cargando.set(true);
          this.error.set(null);
          return this.api.agenda({ ...dia, ...filtros }).pipe(
            tap(({ citas }) => {
              this.citas.set(citas);
              // Si la cita quedó fuera del filtro, el panel conserva su última versión.
              this.seleccion.update((s) => s && (citas.find((c) => c.id === s.id) ?? s));
              this.cargando.set(false);
            }),
            catchError((e: unknown) => {
              this.citas.set(null);
              this.error.set(describirError(e));
              this.cargando.set(false);
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected valor(evento: Event): string {
    return (evento.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected irA(fecha: string | null): void {
    if (fecha !== '') this.fechaElegida.set(fecha);
  }

  protected mover(dias: number): void {
    const fecha = this.fecha();
    if (fecha) this.fechaElegida.set(sumarDias(fecha, dias));
  }

  protected filtrar(campo: keyof Filtros, valor: string): void {
    this.filtrosDe.set({
      centroId: this.sesion.centroId(),
      valores: { ...this.filtros(), [campo]: valor || undefined },
    });
  }

  protected limpiar(): void {
    this.filtrosDe.set({ centroId: null, valores: {} });
  }

  protected recargar(): void {
    this.recarga.update((n) => n + 1);
  }

  protected alCambiar(cita: Cita): void {
    this.seleccion.update((s) => (s?.id === cita.id ? cita : s));
    this.recargar();
  }

  protected elegir(cita: Cita): void {
    this.seleccion.set(cita);
    afterNextRender(() => this.mostrarEnGrilla(cita.id), { injector: this.injector });
  }

  protected cerrarPanel(): void {
    const id = this.seleccion()?.id;
    this.seleccion.set(null);
    if (id) this.botonDe(id)?.focus();
  }

  /** El panel angosta la grilla: se desplaza solo en horizontal para no mover la página. */
  private mostrarEnGrilla(id: string): void {
    const boton = this.botonDe(id);
    const marco = boton?.closest('.desplazable');
    if (!boton || !marco) return;
    const sobra = boton.getBoundingClientRect().right - marco.getBoundingClientRect().right;
    if (sobra > 0) marco.scrollLeft += sobra + 8;
  }

  private botonDe(id: string): HTMLElement | null {
    return this.raiz.nativeElement.querySelector(`[data-cita="${CSS.escape(id)}"]`);
  }
}
