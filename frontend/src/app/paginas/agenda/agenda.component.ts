import {
  Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Router } from '@angular/router';
import { EMPTY, catchError, switchMap, tap } from 'rxjs';
import { ApiService } from '../../api/api.service';
import { describirError, type ErrorVisible } from '../../api/errores';
import type { Cita, FiltrosAgenda } from '../../api/modelos';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { ESTADOS_CITA, etiquetaEstado } from '../../core/estados';
import { fechaLarga } from '../../core/fechas';
import { SelectorDiaComponent } from '../../core/selector-dia.component';
import { SesionService } from '../../core/sesion.service';
import { armarGrilla } from './grilla';
import { PanelCitaComponent } from './panel-cita.component';

type Filtros = Pick<FiltrosAgenda, 'especialidadCodigo' | 'profesionalId' | 'boxId' | 'estado'>;

@Component({
  selector: 'app-agenda',
  imports: [AvisoErrorComponent, PanelCitaComponent, SelectorDiaComponent],
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.css',
})
export class AgendaComponent {
  private readonly api = inject(ApiService);
  private readonly sesion = inject(SesionService);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly anunciador = inject(LiveAnnouncer);

  /** Enlace a una cita: ?fecha=&centro=&cita=. Se aplica una vez y se quita de la dirección. */
  readonly fecha = input<string>();
  readonly centro = input<string>();
  readonly cita = input<string>();
  private citaPorAbrir: string | undefined;

  private readonly recarga = signal(0);
  private readonly filtrosDe = signal<{ centroId: string | null; valores: Filtros }>({
    centroId: null,
    valores: {},
  });

  protected readonly citas = signal<Cita[] | null>(null);
  protected readonly error = signal<ErrorVisible | null>(null);
  protected readonly cargando = signal(true);
  protected readonly seleccion = signal<Cita | null>(null);

  protected readonly fechaTexto = computed(() => {
    const fecha = this.sesion.fecha();
    return fecha && fechaLarga(fecha);
  });

  /** Los filtros pertenecen a un centro: al cambiarlo dejan de aplicar. */
  protected readonly filtros = computed<Filtros>(() => {
    const { centroId, valores } = this.filtrosDe();
    return centroId === this.sesion.centroId() ? valores : {};
  });
  protected readonly hayFiltros = computed(() => Object.values(this.filtros()).some(Boolean));

  private readonly catalogo = computed(() => this.sesion.catalogos()?.especialidades ?? []);
  protected readonly profesionales = computed(() =>
    (this.sesion.catalogos()?.profesionales ?? [])
      .filter((p) => p.centroId === this.sesion.centroId())
      .map((p) => ({
        id: p.id,
        especialidadCodigo: p.especialidadCodigo,
        especialidad: this.catalogo().find((e) => e.codigo === p.especialidadCodigo)?.valor ?? '',
      })),
  );
  /** El catálogo N231 trae 76; solo sirven las que se atienden en el centro. */
  protected readonly especialidades = computed(() =>
    this.catalogo().filter((e) => this.profesionales().some((p) => p.especialidadCodigo === e.codigo)),
  );
  protected readonly boxes = computed(() =>
    (this.sesion.catalogos()?.boxes ?? []).filter((b) => b.centroId === this.sesion.centroId()),
  );
  protected readonly estados = ESTADOS_CITA;
  protected readonly etiquetaEstado = etiquetaEstado;

  /**
   * El estado se filtra en pantalla (FE-10): los contadores cuentan todas las citas que dejan pasar
   * fecha, centro, especialidad, profesional y box, para que una tarjeta activa no deje en 0 a las demás.
   */
  protected readonly estadoActivo = computed(() => this.filtros().estado);
  protected readonly visibles = computed(() => {
    const estado = this.estadoActivo();
    const todas = this.citas() ?? [];
    return estado ? todas.filter((c) => c.estado === estado) : todas;
  });
  protected readonly grilla = computed(() =>
    armarGrilla(this.visibles(), this.sesion.reloj()?.zona ?? 'America/Santiago', this.sesion.catalogos()?.profesionales),
  );
  protected readonly totales = computed(() =>
    ESTADOS_CITA.map((e) => ({
      ...e,
      total: (this.citas() ?? []).filter((c) => c.estado === e.codigo).length,
    })),
  );

  // El reloj se renueva cada 30 s; al ser texto, no se recarga si la consulta es la misma.
  private readonly consulta = computed(() => {
    const fecha = this.sesion.fecha();
    const centroId = this.sesion.centroId();
    return fecha && centroId
      ? JSON.stringify({ dia: { fecha, centroId }, filtros: { ...this.filtros(), estado: undefined }, recarga: this.recarga() })
      : null;
  });

  constructor() {
    effect(() => {
      const [fecha, centro, cita] = [this.fecha(), this.centro(), this.cita()];
      if (fecha || centro || cita) untracked(() => this.abrirEnlace(fecha, centro, cita));
    });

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
              const enlazada = citas.find((c) => c.id === this.citaPorAbrir);
              this.citaPorAbrir = undefined;
              if (enlazada) this.elegir(enlazada);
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

  protected filtrar(campo: keyof Filtros, valor: string): void {
    this.filtrosDe.set({
      centroId: this.sesion.centroId(),
      valores: { ...this.filtros(), [campo]: valor || undefined },
    });
  }

  /** Pulsar la tarjeta activa quita el filtro; pulsar otra lo cambia. */
  protected alternarEstado(estado: string): void {
    const nuevo = this.estadoActivo() === estado ? '' : estado;
    this.filtrar('estado', nuevo);
    const etiqueta = etiquetaEstado(estado as Cita['estado']);
    void this.anunciador.announce(nuevo
      ? `Filtro ${etiqueta}: ${this.visibles().length} citas.`
      : `Sin filtro de estado: ${this.visibles().length} citas.`);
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

  private abrirEnlace(fecha?: string, centro?: string, cita?: string): void {
    if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) this.sesion.elegirFecha(fecha);
    if (centro && this.sesion.centros().some((c) => c.id === centro)) this.sesion.elegirCentro(centro);
    if (cita) {
      this.limpiar();
      this.citaPorAbrir = cita;
      this.recargar();
    }
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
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
