import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import type { Agenda, Cita, Cupo, TransicionResponse } from '../api/modelos';
import { mockApiInterceptor, reiniciarMocks } from './mock-api.interceptor';

describe('mockApiInterceptor', () => {
  let http: HttpClient;

  beforeEach(() => {
    reiniciarMocks();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockApiInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
  });

  const agenda = (params: Record<string, string>) =>
    firstValueFrom(http.get<Agenda>('/api/agenda', { params }));

  const fallo = async (peticion: Promise<unknown>): Promise<HttpErrorResponse> => {
    try {
      await peticion;
    } catch (e) {
      return e as HttpErrorResponse;
    }
    throw new Error('Se esperaba un error HTTP');
  };

  it('entrega las 51 citas del 16-12 con los totales de agenda.csv', async () => {
    const r = await agenda({ fecha: '2026-12-16', centroId: 'CEN-01' });
    expect(r.citas.length).toBe(51);
    expect(r.totales).toEqual({
      agendada: 1, confirmada: 2, llego: 0, atendida: 39, cancelada: 0, no_asistio: 9,
    });
  });

  it('conserva CIT-0068 según la fuente, con código N231 y alias', async () => {
    const r = await agenda({ fecha: '2026-12-17', centroId: 'CEN-01' });
    const cita = r.citas.find((c) => c.id === 'CIT-0068') as Cita;
    expect(cita).toEqual(jasmine.objectContaining({
      inicio: '2026-12-17T10:00:00-03:00',
      fin: '2026-12-17T10:30:00-03:00',
      profesionalId: 'PROF-01',
      boxId: 'B1',
      estado: 'confirmada',
      especialidad: { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' },
    }));
  });

  it('marca el riesgo de PAC-052 en CIT-0049 con sus dos fechas', async () => {
    const r = await agenda({ fecha: '2026-12-16', centroId: 'CEN-01' });
    expect(r.citas.find((c) => c.id === 'CIT-0049')?.riesgoInasistencia).toEqual({
      riesgo: true, conteo: 2, fechas: ['2026-10-05', '2026-11-20'],
    });
  });

  it('aplica los filtros opcionales del contrato', async () => {
    const r = await agenda({
      fecha: '2026-12-16', centroId: 'CEN-01', especialidadCodigo: '3', profesionalId: 'PROF-01',
      boxId: 'B1', estado: 'atendida',
    });
    expect(r.citas.length).toBeGreaterThan(0);
    expect(r.citas.every((c) => c.profesionalId === 'PROF-01' && c.estado === 'atendida')).toBeTrue();
  });

  it('no inventa citas para CEN-02', async () => {
    expect((await agenda({ fecha: '2026-12-16', centroId: 'CEN-02' })).citas).toEqual([]);
  });

  it('responde 400 si falta un parámetro obligatorio', async () => {
    const e = await fallo(agenda({ fecha: '2026-12-16' }));
    expect(e.status).toBe(400);
    expect(e.error.codigo).toBe('PARAMETRO_REQUERIDO');
  });

  it('responde 501 explícito en lo no simulado, sin fingir éxito', async () => {
    const e = await fallo(firstValueFrom(http.post('/api/cupos/CUP-1/ofertas', {})));
    expect(e.status).toBe(501);
    expect(e.error.codigo).toBe('MOCK_NO_IMPLEMENTADO');
  });

  it('deja pasar lo que no es API', () => {
    http.get('/favicon.ico').subscribe();
    expect(TestBed.inject(HttpTestingController).match('/favicon.ico').length).toBe(1);
  });

  describe('transiciones', () => {
    const mover = (id: string, destino: string, version = 1, clave = crypto.randomUUID() as string) =>
      firstValueFrom(
        http.post<TransicionResponse>(
          `/api/citas/${id}/transiciones`, { destino, version },
          { headers: { 'X-Usuario-Id': 'USR-SEC-01', 'Idempotency-Key': clave } },
        ),
      );

    it('cambia el estado, sube la versión y lo refleja en la agenda', async () => {
      const r = await mover('CIT-0049', 'confirmada');
      expect(r.cita).toEqual(jasmine.objectContaining({
        estado: 'confirmada', version: 2, accionesPermitidas: ['llego', 'cancelada', 'no_asistio'],
      }));
      expect((await agenda({ fecha: '2026-12-16', centroId: 'CEN-01' })).totales.confirmada).toBe(3);
    });

    it('al cancelar con antelación entrega el cupo y lo lista', async () => {
      const r = await mover('CIT-0068', 'cancelada');
      expect(r.cupoLiberado?.citaOrigenId).toBe('CIT-0068');
      expect(r.cita.cupoId).toBe(r.cupoLiberado!.id);
      const cupos = await firstValueFrom(
        http.get<Cupo[]>('/api/cupos', { params: { fecha: '2026-12-17', centroId: 'CEN-01' } }),
      );
      expect(cupos.map((c) => c.id)).toEqual([r.cupoLiberado!.id]);
    });

    it('la inasistencia no libera cupo', async () => {
      expect((await mover('CIT-0068', 'no_asistio')).cupoLiberado).toBeNull();
    });

    it('rechaza con 409 una transición no permitida y una versión antigua', async () => {
      expect((await fallo(mover('CIT-0001', 'no_asistio'))).error.codigo).toBe('TRANSICION_INVALIDA');
      await mover('CIT-0068', 'llego');
      const e = await fallo(mover('CIT-0068', 'atendida', 1));
      expect(e.status).toBe(409);
      expect(e.error.codigo).toBe('VERSION_DESACTUALIZADA');
    });

    it('repite el resultado con la misma clave y rechaza la clave con otro contenido', async () => {
      const primera = await mover('CIT-0068', 'llego', 1, 'k1');
      expect(await mover('CIT-0068', 'llego', 1, 'k1')).toEqual(primera);
      expect((await fallo(mover('CIT-0068', 'cancelada', 1, 'k1'))).error.codigo).toBe('IDEMPOTENCIA_CONFLICTO');
    });
  });
});
