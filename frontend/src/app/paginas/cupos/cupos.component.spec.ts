import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Candidatos, Cupo, Oferta } from '../../api/modelos';
import { SesionService } from '../../core/sesion.service';
import { candidatosDePrueba, cupoDePrueba, ofertaDePrueba } from './cupo.prueba';
import { CuposComponent } from './cupos.component';

describe('CuposComponent', () => {
  let fixture: ComponentFixture<CuposComponent>;
  let raiz: HTMLElement;
  let servidor: HttpTestingController;
  let sesion: SesionService;

  const asentar = async () => {
    // whenStable esperaría también las peticiones que siguen en curso.
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
    }
    fixture.detectChanges();
  };
  const responderLista = async (cupos: Cupo[]) => {
    servidor.expectOne((r) => r.url === '/api/cupos').flush(cupos);
    await asentar();
  };
  const responderDetalle = async (candidatos: Candidatos = candidatosDePrueba(), ofertas: Oferta[] = [], id = 'CUPO-1') => {
    servidor.expectOne(`/api/cupos/${id}/candidatos`).flush(candidatos);
    servidor.expectOne(`/api/cupos/${id}/ofertas`).flush(ofertas);
    await asentar();
  };
  const montar = async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    sesion = TestBed.inject(SesionService);
    sesion.reloj.set({ ahora: '2026-12-17T09:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
    sesion.usuario.set({ id: 'U1', nombre: 'Secretaria demo', rol: 'secretaria', centroId: 'CEN-01' });
    sesion.centroId.set('CEN-01');
    servidor = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CuposComponent);
    raiz = fixture.nativeElement;
    await asentar();
  };
  const boton = (texto: string, dentro: ParentNode = raiz) =>
    Array.from(dentro.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === texto);
  const confirmar = async (texto: string) => {
    boton(texto, TestBed.inject(OverlayContainer).getContainerElement())!.click();
    await asentar();
  };

  it('pide los cupos del día y centro, y muestra el tiempo que queda', async () => {
    await montar();
    const pedido = servidor.expectOne((r) => r.url === '/api/cupos');
    expect(pedido.request.params.get('fecha')).toBe('2026-12-17');
    expect(pedido.request.params.get('centroId')).toBe('CEN-01');
    pedido.flush([cupoDePrueba()]);
    await asentar();
    const fila = raiz.querySelector('[data-cupo=CUPO-1]')!.textContent;
    for (const texto of ['10:00', 'Cardiología', 'PROF-01', 'B1', 'Por ofrecer', 'Faltan 1 h']) expect(fila).toContain(texto);
  });

  it('explica el día sin cupos', async () => {
    await montar();
    await responderLista([]);
    expect(raiz.textContent).toContain('No hay cupos liberados');
  });

  it('muestra el error del servidor y permite reintentar', async () => {
    await montar();
    servidor.expectOne((r) => r.url === '/api/cupos').flush(
      { title: 'No encontrado', detail: 'Centro inexistente.', status: 404, codigo: 'X', correlationId: 'abc' },
      { status: 404, statusText: 'Not Found' },
    );
    await asentar();
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Centro inexistente.');
    boton('Reintentar')!.click();
    await asentar();
    servidor.expectOne((r) => r.url === '/api/cupos');
  });

  it('dice quién canceló la cita que liberó el cupo (BE-20)', async () => {
    await montar();
    await responderLista([cupoDePrueba({ liberadoPor: { usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas', rol: 'secretaria' } })]);
    await responderDetalle();
    expect(raiz.querySelector('section.detalle .origen')!.textContent!.replace(/\s+/g, ' '))
      .toContain('Cancelada por Daniela Montes Rojas (Secretaría).');
  });

  it('sin evento de cancelación no nombra a nadie', async () => {
    await montar();
    await responderLista([cupoDePrueba()]);
    await responderDetalle();
    expect(raiz.querySelector('section.detalle .origen')!.textContent).not.toContain('Cancelada por');
  });

  it('muestra candidatos y exclusiones en el orden y con el motivo del servidor', async () => {
    await montar();
    await responderLista([cupoDePrueba()]);
    await responderDetalle();
    const texto = raiz.querySelector('section.detalle')!.textContent!;
    expect(texto).toContain('Motivo del servidor.');
    expect(texto).toContain('28-11-2026');
    expect(texto).toContain('Corresponde a otro centro.');
    expect(texto.indexOf('PAC-022')).toBeLessThan(texto.indexOf('PAC-014'));
  });

  it('ofrece al recomendado con actor y clave, y reintenta con la misma clave', async () => {
    await montar();
    await responderLista([cupoDePrueba()]);
    await responderDetalle();
    boton('Ofrecer a PAC-022')!.click();
    const primera = servidor.expectOne({ method: 'POST', url: '/api/cupos/CUPO-1/ofertas' });
    expect(primera.request.body).toEqual({ pacienteId: 'PAC-022' });
    expect(primera.request.headers.get('X-Usuario-Id')).toBe('U1');
    fixture.detectChanges();
    expect(boton('Ofrecer a PAC-022')!.disabled).toBeTrue();
    primera.error(new ProgressEvent('error'));
    fixture.detectChanges();
    boton('Reintentar')!.click();
    const segunda = servidor.expectOne({ method: 'POST', url: '/api/cupos/CUPO-1/ofertas' });
    expect(segunda.request.headers.get('Idempotency-Key')).toBe(primera.request.headers.get('Idempotency-Key'));
    segunda.flush(ofertaDePrueba());
    await asentar();
    await responderLista([cupoDePrueba({ estadoGestion: 'ofrecido', ofertaPendiente: ofertaDePrueba() })]);
    expect(raiz.textContent).toContain('Oferta en curso');
    expect(boton('Ofrecer a PAC-022')).toBeUndefined();
    expect(boton('Aceptó')).toBeDefined();
  });

  it('al rechazar informa a quién se ofreció después', async () => {
    await montar();
    const ofrecido = cupoDePrueba({ estadoGestion: 'ofrecido', ofertaPendiente: ofertaDePrueba() });
    await responderLista([ofrecido]);
    await responderDetalle(candidatosDePrueba(), [ofertaDePrueba()]);
    boton('Rechazó')!.click();
    servidor.expectNone('/api/ofertas/OF-1/respuesta');
    await confirmar('Registrar');
    const enviada = servidor.expectOne('/api/ofertas/OF-1/respuesta');
    expect(enviada.request.body).toEqual({ respuesta: 'rechazo' });
    const siguiente = ofertaDePrueba({ id: 'OF-2', pacienteId: 'PAC-014' });
    enviada.flush({
      oferta: ofertaDePrueba({ respuesta: 'rechazo' }), cupo: { ...ofrecido, ofertaPendiente: siguiente },
      siguienteOferta: siguiente, citaCreada: null,
    });
    fixture.detectChanges();
    expect(raiz.querySelector('[role=status]')?.textContent).toContain('PAC-014');
  });

  it('al aceptar muestra la cita creada', async () => {
    await montar();
    const ofrecido = cupoDePrueba({ estadoGestion: 'ofrecido', ofertaPendiente: ofertaDePrueba() });
    await responderLista([ofrecido]);
    await responderDetalle();
    boton('Aceptó')!.click();
    await confirmar('Registrar');
    servidor.expectOne('/api/ofertas/OF-1/respuesta').flush({
      oferta: ofertaDePrueba({ respuesta: 'acepto' }),
      cupo: { ...ofrecido, estadoGestion: 'recuperado', ofertaPendiente: null, citaRecuperadaId: 'CIT-R' },
      siguienteOferta: null, citaCreada: { id: 'CIT-R' },
    });
    fixture.detectChanges();
    expect(raiz.querySelector('[role=status]')?.textContent).toContain('CIT-R');
    expect(raiz.querySelector('[role=status] a')?.getAttribute('href')).toContain('cita=CIT-R');
  });

  it('ante un conflicto actualiza y no ofrece reintentar', async () => {
    await montar();
    await responderLista([cupoDePrueba()]);
    await responderDetalle();
    boton('Ofrecer a PAC-022')!.click();
    servidor.expectOne({ method: 'POST', url: '/api/cupos/CUPO-1/ofertas' }).flush(
      { title: 'Conflicto', detail: 'Ya existe una oferta pendiente.', status: 409, codigo: 'X', correlationId: 'abc' },
      { status: 409, statusText: 'Conflict' },
    );
    await asentar();
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Ya existe una oferta pendiente.');
    expect(boton('Reintentar')).toBeUndefined();
    servidor.expectOne((r) => r.url === '/api/cupos');
  });

  it('muestra el historial de ofertas del cupo', async () => {
    await montar();
    await responderLista([cupoDePrueba()]);
    await responderDetalle(candidatosDePrueba(), [
      ofertaDePrueba({ respuesta: 'no_contesto', respondidaEn: '2026-12-17T09:05:00-03:00', actorRespuestaId: 'U1' }),
    ]);
    const tabla = raiz.querySelector('app-tabla-ofertas')!.textContent;
    expect(tabla).toContain('PAC-022');
    expect(tabla).toContain('No contestó');
    expect(tabla).toContain('09:05');
  });
});
