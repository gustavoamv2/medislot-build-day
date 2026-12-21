import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Cita } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { SESION_SECRETARIA } from '../../core/auth.service.spec';
import { SesionService } from '../../core/sesion.service';
import { citaDePrueba } from './cita.prueba';
import { PanelCitaComponent } from './panel-cita.component';

describe('PanelCitaComponent', () => {
  let fixture: ComponentFixture<PanelCitaComponent>;
  let raiz: HTMLElement;
  let servidor: HttpTestingController;

  const montar = (cambios: Partial<Cita> = {}) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const sesion = TestBed.inject(SesionService);
    sesion.reloj.set({ ahora: '2026-12-16T12:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
    sesion.usuario.set({ id: 'U1', nombre: 'Secretaria demo', rol: 'secretaria', centroId: 'CEN-01' });
    servidor = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PanelCitaComponent);
    fixture.componentRef.setInput('cita', citaDePrueba(cambios));
    raiz = fixture.nativeElement;
    fixture.detectChanges();
  };

  const botones = () => Array.from(raiz.querySelectorAll<HTMLButtonElement>('.acciones button'));
  const pulsar = (texto: string) => {
    botones().find((b) => b.textContent?.trim() === texto)!.click();
    fixture.detectChanges();
  };
  const dialogo = () => TestBed.inject(OverlayContainer).getContainerElement();
  const confirmar = async (texto: string) => {
    Array.from(dialogo().querySelectorAll('button')).find((b) => b.textContent?.trim() === texto)!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const peticion = (): TestRequest => servidor.expectOne('/api/citas/CIT-1/transiciones');

  it('muestra el historial de estados del servidor con fecha y quién hizo cada cambio (BE-20)', () => {
    montar({
      origen: { tipo: 'recuperada', creadaEn: '2026-12-16T09:00:00-03:00', creadaPor: { usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas', rol: 'secretaria' } },
      historialEstados: [
        { id: 'E1', desde: 'creada', hacia: 'agendada', ocurridaEn: '2026-12-16T09:00:00-03:00', correlationId: 'c1',
          actor: { usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas', rol: 'secretaria' } },
        { id: 'E2', desde: 'agendada', hacia: 'confirmada', ocurridaEn: '2026-12-16T09:30:00-03:00', correlationId: 'c2',
          actor: { usuarioId: 'SEC-DEMO-02', nombreCompleto: null, rol: null } },
      ],
    });
    const filas = Array.from(raiz.querySelectorAll('[data-testid=historial-estados] li')).map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
    expect(filas).toEqual([
      '16-12-2026 09:00 Agendada Daniela Montes Rojas (Secretaría)',
      '16-12-2026 09:30 Agendada → Confirmada SEC-DEMO-02',
    ]);
    expect(raiz.textContent).toContain('Daniela Montes Rojas (Secretaría)');
  });

  it('sin eventos registrados lo dice y no inventa historia; una cita de demo se rotula «Demo simulada»', () => {
    montar({ origen: { tipo: 'simulada', creadaEn: null, creadaPor: null }, historialEstados: [],
      paciente: { pacienteId: 'PAC-901', nombres: 'T', apellidoPaterno: 'V', apellidoMaterno: 'S', nombreCompleto: 'Paciente Ficticio', edad: 20 },
      profesional: { profesionalId: 'PROF-09', nombreCompleto: 'Médico Ficticio' } });
    expect(raiz.querySelector('[data-testid=historial-estados]')!.textContent).toContain('Sin cambios de estado registrados en MediSlot.');
    expect(raiz.textContent).toContain('Demo simulada');
  });

  it('un servidor sin historial (legacy) no muestra la sección', () => {
    montar();
    expect(raiz.querySelector('[data-testid=historial-estados]')).toBeNull();
  });

  it('ofrece solo las acciones que permite el servidor', () => {
    montar();
    expect(botones().map((b) => b.textContent?.trim())).toEqual([
      'Registrar llegada', 'Cancelar cita', 'Registrar inasistencia',
    ]);
  });

  it('secretaría no finaliza atenciones: eso lo hace el médico desde su agenda (FE-16)', () => {
    // El API clínico ya no ofrece 'atendida' a secretaría; si un servidor lo hiciera, tampoco se muestra.
    for (const accionesPermitidas of [[], ['atendida']] as Cita['accionesPermitidas'][]) {
      TestBed.resetTestingModule();
      montar({ estado: 'llego', accionesPermitidas });
      expect(botones()).toEqual([]);
      expect(raiz.querySelector('.acciones')!.textContent).toContain('El médico registra y finaliza la atención');
      expect(raiz.textContent).not.toContain('no admite más cambios');
    }
  });

  it('en modo clínico toma el rol de la sesión con cookie', () => {
    montar({ estado: 'llego', accionesPermitidas: ['atendida'] });
    TestBed.inject(SesionService).usuario.set({ id: 'U1', nombre: 'Secretaria demo', centroId: 'CEN-01' } as never);
    TestBed.inject(AuthService).adoptar(SESION_SECRETARIA);
    fixture.detectChanges();
    expect(botones()).toEqual([]);
  });

  it('pulsar dos veces seguidas abre un solo diálogo', () => {
    montar();
    pulsar('Cancelar cita');
    pulsar('Cancelar cita');
    expect(dialogo().querySelectorAll('app-confirmar').length).toBe(1);
  });

  it('explica que una cita cerrada no admite cambios', () => {
    montar({ estado: 'atendida', accionesPermitidas: [] });
    expect(botones()).toEqual([]);
    expect(raiz.textContent).toContain('no admite más cambios');
  });

  it('explica el riesgo con el conteo y las fechas', () => {
    montar({ riesgoInasistencia: { riesgo: true, conteo: 2, fechas: ['2026-10-05', '2026-11-20'] } });
    expect(raiz.textContent).toContain('Riesgo de inasistencia');
    expect(raiz.textContent).toContain('2 inasistencias');
    expect(raiz.textContent).toContain('05-10-2026');
    expect(raiz.textContent).toContain('20-11-2026');
  });

  it('envía destino, versión, actor y clave, y comunica la cita actualizada', () => {
    montar();
    let cambiada: Cita | undefined;
    fixture.componentInstance.cambiada.subscribe((c) => (cambiada = c));
    pulsar('Registrar llegada');
    const enviada = peticion();
    const { request } = enviada;
    expect(request.body).toEqual({ destino: 'llego', version: 4 });
    expect(request.headers.get('X-Usuario-Id')).toBe('U1');
    expect(request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(botones().every((b) => b.disabled)).toBeTrue();
    const cita = citaDePrueba({ estado: 'llego', version: 5 });
    enviada.flush({ cita, cupoLiberado: null, motivoNoLiberacion: null });
    expect(cambiada).toEqual(cita);
  });

  it('pide confirmación antes de cancelar y no envía nada si se desiste', async () => {
    montar();
    pulsar('Cancelar cita');
    expect(dialogo().textContent).toContain('CIT-1');
    await confirmar('Volver');
    servidor.expectNone('/api/citas/CIT-1/transiciones');
  });

  it('informa el cupo liberado al cancelar', async () => {
    montar();
    pulsar('Cancelar cita');
    await confirmar('Cancelar cita');
    const cita = citaDePrueba({ estado: 'cancelada', accionesPermitidas: [], version: 5, cupoId: 'CUP-1' });
    peticion().flush({ cita, cupoLiberado: { id: 'CUP-1' }, motivoNoLiberacion: null });
    fixture.componentRef.setInput('cita', cita);
    fixture.detectChanges();
    expect(raiz.querySelector('[role=status]')?.textContent).toContain('Se liberó un cupo');
    expect(raiz.querySelector('a[href="/cupos"]')).not.toBeNull();
  });

  it('informa el motivo del servidor cuando la cancelación no libera cupo', async () => {
    montar();
    pulsar('Cancelar cita');
    await confirmar('Cancelar cita');
    const cita = citaDePrueba({ estado: 'cancelada', accionesPermitidas: [], version: 5 });
    peticion().flush({ cita, cupoLiberado: null, motivoNoLiberacion: 'Faltaban 30 minutos.' });
    fixture.detectChanges();
    const estado = raiz.querySelector('[role=status]')?.textContent;
    expect(estado).toContain('No se liberó un cupo');
    expect(estado).toContain('Faltaban 30 minutos.');
  });

  it('reintenta con la misma clave tras un fallo de red', () => {
    montar();
    pulsar('Registrar llegada');
    const primera = peticion();
    primera.error(new ProgressEvent('error'));
    fixture.detectChanges();
    raiz.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    expect(peticion().request.headers.get('Idempotency-Key'))
      .toBe(primera.request.headers.get('Idempotency-Key'));
  });

  it('ante un 409 muestra el motivo y pide recargar la agenda', () => {
    montar();
    let conflictos = 0;
    fixture.componentInstance.conflicto.subscribe(() => conflictos++);
    pulsar('Registrar llegada');
    peticion().flush(
      { title: 'Conflicto', status: 409, detail: 'Otra persona cambió la cita.', codigo: 'V', correlationId: 'c' },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(raiz.querySelector('[role=alert]')?.textContent).toContain('Otra persona cambió la cita.');
    expect(conflictos).toBe(1);
    // Repetir a ciegas sobre un estado que cambió no es válido: se elige de nuevo la acción.
    expect(raiz.querySelector('[role=alert] button')).toBeNull();
  });

  describe('modo clínico (FE-07)', () => {
    const dato = (etiqueta: string) =>
      Array.from(raiz.querySelectorAll('dl > div')).find((d) => d.querySelector('dt')?.textContent?.trim() === etiqueta)
        ?.querySelector('dd')?.textContent?.replace(/\s+/g, ' ').trim();
    const clinica: Partial<Cita> = {
      paciente: {
        pacienteId: 'PAC-001', nombres: 'Camila', apellidoPaterno: 'Araya', apellidoMaterno: 'Bustos',
        nombreCompleto: 'Camila Araya Bustos', edad: 45,
      },
      profesional: { profesionalId: 'PROF-01', nombreCompleto: 'Andrea Solís Becerra' },
      origen: { tipo: 'importada', creadaEn: null, creadaPor: null },
    };

    it('identifica al paciente, al médico tratante y el origen, sin inventar lo que falta', () => {
      montar(clinica);
      expect(dato('Paciente')).toBe('Camila Araya Bustos, 45 años PAC-001');
      expect(dato('Médico tratante')).toBe('Andrea Solís Becerra PROF-01');
      expect(dato('Origen')).toBe('Importada del registro original');
      expect(dato('Agendada el')).toBe('No disponible');
      expect(dato('Agendada por')).toBe('No disponible');
      const enlace = raiz.querySelector<HTMLAnchorElement>('a[data-testid=ver-paciente]');
      expect(enlace?.getAttribute('href')).toBe('/pacientes/PAC-001');
    });

    it('muestra quién y cuándo agendó una cita recuperada', () => {
      montar({
        ...clinica,
        paciente: { ...clinica.paciente!, nombreCompleto: null, edad: null },
        origen: {
          tipo: 'recuperada', creadaEn: '2026-12-16T11:05:00-03:00',
          creadaPor: { usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas' },
        },
      });
      expect(dato('Paciente')).toBe('No disponible PAC-001');
      expect(dato('Origen')).toBe('Recuperada desde un cupo liberado');
      expect(dato('Agendada el')).toBe('16-12-2026 11:05');
      expect(dato('Agendada por')).toBe('Daniela Montes Rojas');
    });

    it('sin datos clínicos (contrato v1.0.1) conserva la vista anterior', () => {
      montar();
      expect(dato('Paciente')).toBe('PAC-001');
      expect(dato('Profesional')).toBe('PROF-01');
      expect(dato('Origen')).toBeUndefined();
      expect(raiz.querySelector('a[data-testid=ver-paciente]')).toBeNull();
    });
  });

  it('se cierra con Escape', () => {
    montar();
    let cierres = 0;
    fixture.componentInstance.cerrar.subscribe(() => cierres++);
    raiz.querySelector('aside')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(cierres).toBe(1);
  });
});
