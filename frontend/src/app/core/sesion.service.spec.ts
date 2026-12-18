import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { INTERVALO_RELOJ_MS, SesionService } from './sesion.service';

const usuarios = [
  { id: 'U0', nombre: 'Otra jefatura', rol: 'jefa', centroId: 'CEN-02' },
  { id: 'U1', nombre: 'Secretaria demo', rol: 'secretaria', centroId: 'CEN-01' },
  { id: 'U2', nombre: 'Jefatura demo', rol: 'jefa', centroId: 'CEN-02' },
];
const catalogos = {
  centros: [{ id: 'CEN-01', nombre: 'Uno' }, { id: 'CEN-02', nombre: 'Dos' }],
  profesionales: [], boxes: [], especialidades: [], estados: [], tiposConsulta: [], tiposIdentificador: [],
};
const reloj = (ahora: string) => ({ ahora, zona: 'America/Santiago', modoDemo: true });

describe('SesionService', () => {
  let sesion: SesionService;
  let servidor: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    sesion = TestBed.inject(SesionService);
    servidor = TestBed.inject(HttpTestingController);
  });

  const cargar = () => {
    sesion.iniciar();
    servidor.expectOne('/api/secretarias').flush(usuarios);
    servidor.expectOne('/api/catalogos').flush(catalogos);
    servidor.expectOne('/api/sistema/reloj').flush(reloj('2026-12-16T12:00:00-03:00'));
  };

  it('parte con una secretaria aunque el API liste antes a la jefatura, con su centro y la fecha del servidor', fakeAsync(() => {
    cargar();
    expect(sesion.fase()).toBe('lista');
    expect(sesion.usuario()?.id).toBe('U1');
    expect(sesion.centroId()).toBe('CEN-01');
    expect(sesion.fechaHoy()).toBe('2026-12-16');
    discardPeriodicTasks();
  }));

  it('al cambiar de usuario pasa al centro de ese usuario', fakeAsync(() => {
    cargar();
    sesion.elegirUsuario('U2');
    expect(sesion.usuario()?.id).toBe('U2');
    expect(sesion.centroId()).toBe('CEN-02');
    discardPeriodicTasks();
  }));

  it('permite ver otro centro sin cambiar de usuario', fakeAsync(() => {
    cargar();
    sesion.elegirCentro('CEN-02');
    expect(sesion.centroId()).toBe('CEN-02');
    expect(sesion.usuario()?.id).toBe('U1');
    discardPeriodicTasks();
  }));

  it('comparte el día elegido y vuelve a seguir al servidor', fakeAsync(() => {
    cargar();
    sesion.elegirFecha('2026-12-18');
    expect(sesion.fecha()).toBe('2026-12-18');
    sesion.elegirFecha(null);
    expect(sesion.fecha()).toBe('2026-12-16');
    discardPeriodicTasks();
  }));

  it('vuelve a pedir la hora al servidor en vez de avanzarla localmente', fakeAsync(() => {
    cargar();
    tick(INTERVALO_RELOJ_MS);
    servidor.expectOne('/api/sistema/reloj').flush(reloj('2026-12-17T09:30:00-03:00'));
    expect(sesion.reloj()?.ahora).toBe('2026-12-17T09:30:00-03:00');
    expect(sesion.fechaHoy()).toBe('2026-12-17');
    discardPeriodicTasks();
  }));

  it('conserva la última hora y avisa si el reloj deja de responder, hasta que se recupera', fakeAsync(() => {
    cargar();
    tick(INTERVALO_RELOJ_MS);
    servidor.expectOne('/api/sistema/reloj').error(new ProgressEvent('error'));
    expect(sesion.reloj()?.ahora).toBe('2026-12-16T12:00:00-03:00');
    expect(sesion.relojDesactualizado()).toBeTrue();
    tick(INTERVALO_RELOJ_MS);
    servidor.expectOne('/api/sistema/reloj').flush(reloj('2026-12-16T12:01:00-03:00'));
    expect(sesion.relojDesactualizado()).toBeFalse();
    discardPeriodicTasks();
  }));

  it('informa el error inicial y permite reintentar', fakeAsync(() => {
    sesion.iniciar();
    servidor.expectOne('/api/secretarias').error(new ProgressEvent('error'));
    expect(sesion.fase()).toBe('error');
    expect(sesion.error()?.titulo).toBe('Sin conexión con el servidor');
    servidor.match(() => true);
    cargar();
    expect(sesion.fase()).toBe('lista');
    expect(sesion.error()).toBeNull();
    discardPeriodicTasks();
  }));

  describe('con sesión autenticada (FE-06)', () => {
    const autenticada = {
      usuarioId: 'MED-1', nombreCompleto: 'Médico demo', rol: 'medico' as const,
      centros: [{ id: 'CEN-02', nombre: 'Dos' }], profesionalId: 'PROF-01', permisos: [],
    };

    it('toma el actor y los centros de la sesión, sin pedir la lista de usuarios simulados', fakeAsync(() => {
      sesion.iniciar(autenticada);
      servidor.expectNone('/api/secretarias');
      servidor.expectOne('/api/catalogos').flush(catalogos);
      servidor.expectOne('/api/sistema/reloj').flush(reloj('2026-12-16T12:00:00-03:00'));
      expect(sesion.fase()).toBe('lista');
      expect(sesion.usuario()).toEqual({ id: 'MED-1', nombre: 'Médico demo', centroId: 'CEN-02' });
      expect(sesion.centros().map((c) => c.id)).toEqual(['CEN-02']);
      expect(sesion.centroId()).toBe('CEN-02');
      discardPeriodicTasks();
    }));

    it('al cerrar la sesión deja de seguir el reloj y olvida al actor', fakeAsync(() => {
      sesion.iniciar(autenticada);
      servidor.expectOne('/api/catalogos').flush(catalogos);
      servidor.expectOne('/api/sistema/reloj').flush(reloj('2026-12-16T12:00:00-03:00'));
      sesion.detener();
      tick(INTERVALO_RELOJ_MS * 2);
      servidor.expectNone('/api/sistema/reloj');
      expect(sesion.usuario()).toBeNull();
      expect(sesion.fase()).toBe('cargando');
    }));
  });
});
