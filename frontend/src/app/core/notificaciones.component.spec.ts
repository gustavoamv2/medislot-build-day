import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { NotificacionMedica, PaginaNotificaciones } from '../api/modelos';
import { NotificacionesComponent, PAUSA_RESUMEN_MS } from './notificaciones.component';
import { SesionService } from './sesion.service';

/** Forma de BE-18; datos ficticios solo de prueba. */
const AVISO: NotificacionMedica = {
  id: 'NOT-1', tipo: 'cita_cancelada', profesionalId: 'PROF-01', citaId: 'CIT-0050',
  creadaEn: '2026-12-21T09:15:00-03:00', leida: false, leidaEn: null, estadoEvento: 'cancelada',
  cita: {
    pacienteId: 'PAC-124', pacienteNombreCompleto: 'Matías Muñoz Fuentes',
    inicio: '2026-12-17T14:30:00-03:00', fin: '2026-12-17T15:00:00-03:00', estado: 'cancelada', boxId: 'B1',
    centro: { id: 'CEN-01', nombre: 'Centro ficticio' },
    especialidad: { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' },
  },
};
/** Pausa corta y real: el sondeo corre fuera de Angular. */
const PAUSA = 300;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pagina = (notificaciones: NotificacionMedica[], total = notificaciones.length): PaginaNotificaciones =>
  ({ pagina: 1, tamanoPagina: 20, total, notificaciones });

describe('NotificacionesComponent (FE-15, BE-18)', () => {
  let fixture: ComponentFixture<NotificacionesComponent>;
  let raiz: HTMLElement;
  let servidor: HttpTestingController;
  /** Sin whenStable: con una petición pendiente nunca se estabiliza. */
  const asentar = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await esperar(0);
    }
    fixture.detectChanges();
  };
  const resumen = async (noLeidas: number, total = noLeidas) => {
    servidor.expectOne('/api/notificaciones/resumen').flush({ total, noLeidas });
    await asentar();
  };
  const campana = () => raiz.querySelector<HTMLButtonElement>('button[aria-controls=panel-notificaciones]')!;
  /** Nombre accesible: texto visible y texto solo para lectores, sin el contador decorativo. */
  const nombre = () =>
    Array.from(campana().querySelectorAll('span:not([aria-hidden])')).map((s) => s.textContent).join(' ').trim();
  const lista = () => servidor.expectOne((r) => r.url === '/api/notificaciones');
  const boton = (texto: string) =>
    Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim().startsWith(texto));

  const montar = async (pausa = 60_000) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: PAUSA_RESUMEN_MS, useValue: pausa }],
    });
    TestBed.inject(SesionService).reloj.set({ ahora: '2026-12-16T12:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
    servidor = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NotificacionesComponent);
    raiz = fixture.nativeElement;
    await asentar();
    await esperar(5); // primera consulta del contador al abrir la vista
  };

  it('muestra en la campana los avisos no leídos del servidor y los vuelve a consultar con pausa', async () => {
    await montar(PAUSA);
    await resumen(3, 5);
    expect(nombre()).toBe('Notificaciones (3 sin leer)');
    expect(campana().querySelector('.contador')?.textContent?.trim()).toBe('3');
    expect(campana().getAttribute('aria-expanded')).toBe('false');
    await esperar(PAUSA);
    await resumen(0, 5);
    expect(nombre()).toBe('Notificaciones (ninguna sin leer)');
    expect(campana().querySelector('.contador')).toBeNull();
  });

  it('abre el listado con motivo, paciente, fecha de atención, lugar y estado', async () => {
    await montar();
    await resumen(1);
    campana().click();
    await asentar();
    expect(campana().getAttribute('aria-expanded')).toBe('true');
    const pedido = lista();
    expect(pedido.request.params.get('soloNoLeidas')).toBe('false');
    expect(pedido.request.params.get('pagina')).toBe('1');
    pedido.flush(pagina([AVISO]));
    await asentar();
    const item = raiz.querySelector('#panel-notificaciones li')!.textContent!.replace(/\s+/g, ' ');
    for (const t of ['Cita cancelada', 'Matías Muñoz Fuentes', 'PAC-124', '17-12-2026 14:30', 'Centro ficticio', 'Box B1', 'Cardiología', 'Cancelada', 'Sin leer']) {
      expect(item).toContain(t);
    }
  });

  it('filtra los no leídos en el servidor y avisa si no hay', async () => {
    await montar();
    await resumen(0);
    campana().click();
    await asentar();
    lista().flush(pagina([]));
    await asentar();
    expect(raiz.textContent).toContain('No tienes notificaciones.');
    raiz.querySelector<HTMLInputElement>('input[value=no-leidas]')!.click();
    await asentar();
    const pedido = lista();
    expect(pedido.request.params.get('soloNoLeidas')).toBe('true');
    pedido.flush(pagina([]));
    await asentar();
    expect(raiz.textContent).toContain('No tienes notificaciones sin leer.');
  });

  it('marca como leída con el servidor y actualiza el contador con su respuesta', async () => {
    await montar();
    await resumen(1);
    campana().click();
    await asentar();
    lista().flush(pagina([AVISO]));
    await asentar();
    boton('Marcar como leída')!.click();
    await asentar();
    const patch = servidor.expectOne('/api/notificaciones/NOT-1/leer');
    expect(patch.request.method).toBe('PATCH');
    patch.flush({ id: 'NOT-1', leida: true, leidaEn: '2026-12-21T09:20:00-03:00' });
    await asentar();
    await resumen(0, 1);
    expect(boton('Marcar como leída')).toBeUndefined();
    expect(raiz.querySelector('#panel-notificaciones li')!.textContent).toContain('Leída');
    expect(nombre()).toBe('Notificaciones (ninguna sin leer)');
  });

  it('lleva a la fecha de la cita (no a la del aviso) y la selecciona', async () => {
    await montar();
    await resumen(1);
    campana().click();
    await asentar();
    lista().flush(pagina([AVISO]));
    await asentar();
    const enlace = raiz.querySelector<HTMLAnchorElement>('#panel-notificaciones a')!;
    expect(enlace.getAttribute('href')).toBe('/mi-agenda?fecha=2026-12-17&cita=CIT-0050');
  });

  it('muestra el error del servidor con reintento', async () => {
    await montar();
    await resumen(1);
    campana().click();
    await asentar();
    lista().flush({ title: 'Error', status: 503, detail: 'Avisos no disponibles.' }, { status: 503, statusText: 'Error' });
    await asentar();
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Avisos no disponibles.');
    boton('Reintentar')!.click();
    await asentar();
    lista();
  });
});
