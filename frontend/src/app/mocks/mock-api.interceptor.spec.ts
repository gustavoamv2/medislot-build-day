import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import type { Agenda, Cita } from '../api/modelos';
import { mockApiInterceptor } from './mock-api.interceptor';

describe('mockApiInterceptor', () => {
  let http: HttpClient;

  beforeEach(() => {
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
    const e = await fallo(firstValueFrom(http.post('/api/citas/CIT-0068/transiciones', {})));
    expect(e.status).toBe(501);
    expect(e.error.codigo).toBe('MOCK_NO_IMPLEMENTADO');
  });

  it('deja pasar lo que no es API', () => {
    http.get('/favicon.ico').subscribe();
    expect(TestBed.inject(HttpTestingController).match('/favicon.ico').length).toBe(1);
  });
});
