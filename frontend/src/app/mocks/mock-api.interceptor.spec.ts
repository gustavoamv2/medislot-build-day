import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import type {
  Agenda, Asistencias, PaginaCitas, Cita, Cupo, EstadoAtencion, FichaClinicaDemo, ListaEspera, Oferta, PacienteResumen, Reportes, SesionUsuario,
  TransicionResponse,
} from '../api/modelos';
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

  /** Con FE-06 el mock exige sesión: cada prueba entra con el perfil que usaría la pantalla. */
  const entrar = (perfil: 'secretaria' | 'medico' | 'jefatura', contrasena = 'demo') =>
    firstValueFrom(http.post<SesionUsuario>('/api/auth/login', { usuario: `${perfil}.demo`, contrasena }));
  beforeEach(() => entrar('secretaria'));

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

  const mover = (id: string, destino: string, version = 1, clave = crypto.randomUUID() as string) =>
    firstValueFrom(
      http.post<TransicionResponse>(
        `/api/citas/${id}/transiciones`, { destino, version },
        { headers: { 'X-Usuario-Id': 'USR-SEC-01', 'Idempotency-Key': clave } },
      ),
    );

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
    expect(e.error.codigo).toBe('ENTRADA_INVALIDA');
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

  it('distingue un estado inexistente (400) de una transición prohibida (409)', async () => {
    const casos = [
      [agenda({ fecha: '2026-12-16', centroId: 'CEN-01', estado: 'volando' }), 400, 'ESTADO_INVALIDO'],
      [mover('CIT-0068', 'volando'), 400, 'ESTADO_INVALIDO'],
      [mover('CIT-0001', 'no_asistio'), 409, 'TRANSICION_INVALIDA'],
    ] as const;
    for (const [peticion, status, codigo] of casos) {
      const e = await fallo(peticion);
      expect([e.status, e.error.codigo]).toEqual([status, codigo]);
    }
  });

  describe('lista de espera (propuesta, solo desarrollo)', () => {
    const lista = (centroId: string) =>
      firstValueFrom(http.get<ListaEspera>('/api/lista-espera', { params: { centroId } }));

    it('entrega a los 38 pacientes de CEN-01 en el orden de lista_espera.csv', async () => {
      const r = await lista('CEN-01');
      expect(r.centroId).toBe('CEN-01');
      expect(r.pacientes.length).toBe(38);
      expect(r.pacientes[0]).toEqual({
        pacienteId: 'PAC-048', prioridad: 'Baja', fechaIngreso: '2026-11-16', centroId: 'CEN-01',
        especialidad: { codigo: '53', valor: jasmine.any(String), alias: 'Traumatología' },
        paciente: jasmine.objectContaining({ pacienteId: 'PAC-048', nombreCompleto: jasmine.any(String) }),
      });
      expect(r.pacientes.map((p) => p.pacienteId).slice(1, 3)).toEqual(['PAC-038', 'PAC-053']);
    });

    it('no mezcla centros y exige el centro', async () => {
      expect((await lista('CEN-02')).pacientes.length).toBe(2);
      const e = await fallo(firstValueFrom(http.get('/api/lista-espera')));
      expect(e.status).toBe(400);
    });
  });

  describe('sesión (FE-06, solo desarrollo)', () => {
    const me = () => firstValueFrom(http.get<SesionUsuario>('/api/auth/me'));
    const salir = () => firstValueFrom(http.post('/api/auth/logout', null));

    it('sin sesión responde 401 tanto a /me como al resto del API', async () => {
      await salir();
      expect((await fallo(me())).status).toBe(401);
      expect((await fallo(agenda({ fecha: '2026-12-16', centroId: 'CEN-01' }))).status).toBe(401);
    });

    it('rechaza una contraseña incorrecta con 401 genérico', async () => {
      expect((await fallo(entrar('medico', 'otra'))).status).toBe(401);
    });

    it('entrega la sesión del perfil y la cierra con 204', async () => {
      const s = await entrar('medico');
      expect(s).toEqual(jasmine.objectContaining({ rol: 'medico', profesionalId: 'PROF-01' }));
      expect((await me()).usuarioId).toBe(s.usuarioId);
      await salir();
      expect((await fallo(me())).status).toBe(401);
    });

    it('aplica permisos por perfil con 403', async () => {
      const periodo = { desde: '2026-12-16', hasta: '2026-12-18', centroId: 'CEN-01' };
      expect((await fallo(firstValueFrom(http.get('/api/reportes/cupos', { params: periodo })))).status).toBe(403);
      await entrar('medico');
      expect((await fallo(firstValueFrom(http.get('/api/cupos', { params: periodo })))).status).toBe(403);
      await entrar('jefatura');
      expect((await fallo(agenda({ fecha: '2026-12-16', centroId: 'CEN-01' }))).status).toBe(403);
      expect((await firstValueFrom(http.get<Reportes>('/api/reportes/cupos', { params: periodo }))).liberados).toBe(0);
    });
  });

  describe('gestión clínica (FE-07, solo desarrollo)', () => {
    const leer = <T>(url: string) => firstValueFrom(http.get<T>(url));
    const agendaMedico = (fecha = '2026-12-16') =>
      firstValueFrom(http.get<Agenda>('/api/medicos/me/agenda', { params: { fecha, centroId: 'CEN-01' } }));

    it('la agenda de secretaría trae identidad ficticia, médico tratante y origen sin inventar autor', async () => {
      const { citas } = await agenda({ fecha: '2026-12-16', centroId: 'CEN-01' });
      const cita = citas.find((c) => c.id === 'CIT-0001')!;
      expect(cita.paciente?.pacienteId).toBe('PAC-191');
      expect(cita.paciente?.nombreCompleto).toMatch(/\S+ \S+ \S+/);
      expect(cita.profesional).toEqual({ profesionalId: 'PROF-01', nombreCompleto: jasmine.any(String) });
      expect(cita.origen).toEqual({ tipo: 'importada', creadaEn: null, creadaPor: null });
    });

    it('el médico ve solo sus citas, sin acciones de secretaría', async () => {
      await entrar('medico');
      const { citas } = await agendaMedico();
      expect(citas.length).toBe(9);
      expect(citas.every((c) => c.profesionalId === 'PROF-01' && c.accionesPermitidas.length === 0)).toBeTrue();
    });

    it('la agenda médica es solo para el perfil médico', async () => {
      expect((await fallo(agendaMedico())).status).toBe(403);
    });

    it('resume al paciente con datos ficticios y entrega el historial original tal cual', async () => {
      const resumen = await leer<PacienteResumen>('/api/pacientes/PAC-191/resumen');
      expect(resumen).toEqual(jasmine.objectContaining({ pacienteId: 'PAC-191', identificadorFicha: 'PAC-191', datosFicticios: true }));
      const { asistencias } = await leer<Asistencias>('/api/pacientes/PAC-191/asistencias');
      expect(asistencias.length).toBe(5);
      expect(asistencias[0]).toEqual({ fecha: '2026-10-05', estado: 'no_asistio', fuente: 'original' });
      expect(asistencias.every((a) => a.fuente === 'original')).toBeTrue();
    });

    it('secretaría accede a pacientes en lista de espera de su centro, nunca a la ficha', async () => {
      expect((await leer<PacienteResumen>('/api/pacientes/PAC-048/resumen')).pacienteId).toBe('PAC-048');
      expect((await fallo(leer('/api/pacientes/PAC-191/ficha'))).status).toBe(403);
    });

    it('el médico abre la ficha simulada solo de sus pacientes atendibles', async () => {
      await entrar('medico');
      const ficha = await leer<FichaClinicaDemo>('/api/pacientes/PAC-191/ficha');
      expect(ficha.datosFicticios).toBeTrue();
      expect(ficha.atenciones.length).toBeGreaterThan(0);
      expect([...ficha.atenciones, ...ficha.alergias, ...ficha.resultados].every((r) => r.fuente === 'simulada')).toBeTrue();
      const sinEjemplos = await leer<FichaClinicaDemo>('/api/pacientes/PAC-122/ficha');
      expect(sinEjemplos.atenciones).toEqual([]);
      expect((await fallo(leer('/api/pacientes/PAC-136/ficha'))).status).toBe(403);
      expect((await fallo(leer('/api/pacientes/PAC-168/ficha'))).status).toBe(403);
    });

    it('jefatura no accede a datos individuales de pacientes', async () => {
      await entrar('jefatura');
      expect((await fallo(leer('/api/pacientes/PAC-191/resumen'))).status).toBe(403);
    });
  });

  describe('reporte', () => {
    const periodo = { desde: '2026-12-16', hasta: '2026-12-18', centroId: 'CEN-01' };
    const reporte = async (cambios: Record<string, string> = {}) => {
      await entrar('jefatura');
      const r = await firstValueFrom(http.get<Reportes>('/api/reportes/cupos', { params: { ...periodo, ...cambios } }));
      await entrar('secretaria');
      return r;
    };

    it('cuenta las citas por estado con la misma cohorte que la agenda', async () => {
      const r = await reporte();
      expect(r.citasPorEstado).toEqual({
        agendada: 38, confirmada: 62, llego: 0, atendida: 39, cancelada: 5, no_asistio: 9,
      });
      expect(r.inasistencias).toBe(9);
      const cardiologia = await reporte({ especialidadCodigo: '3' });
      expect(cardiologia.recuperacionPorEspecialidad.map((e) => e.especialidad.codigo)).toEqual(['3']);
    });

    it('refleja las cancelaciones hechas en memoria', async () => {
      await mover('CIT-0068', 'cancelada');
      const r = await reporte();
      expect([r.citasPorEstado.confirmada, r.citasPorEstado.cancelada, r.liberados, r.tasaRecuperacion])
        .toEqual([61, 6, 1, 0]);
      expect(r.recuperacionPorEspecialidad.find((e) => e.especialidad.codigo === '3')?.liberados).toBe(1);
    });

    it('sin citas en el período no inventa una tasa ni ofertas', async () => {
      const r = await reporte({ centroId: 'CEN-02' });
      expect(r.tasaRecuperacion).toBeNull();
      expect(r.citasPorEstado.agendada).toBe(0);
      expect(await firstValueFrom(http.get<Oferta[]>('/api/ofertas', { params: periodo }))).toEqual([]);
    });

    it('rechaza con 400 un período invertido', async () => {
      const e = await fallo(reporte({ desde: '2026-12-20' }));
      expect([e.status, e.error.codigo]).toEqual([400, 'PERIODO_INVALIDO']);
    });
  });

  describe('registro de atención (FE-09, propuesta BE-11, solo desarrollo)', () => {
    const NOTA = { motivo: 'Control ficticio', hallazgos: 'Sin hallazgos (ejemplo)', resultado: 'Alta (ejemplo)', observaciones: null };
    const estado = (id: string) => firstValueFrom(http.get<EstadoAtencion>(`/api/citas/${id}/atencion`));
    const registrar = (id: string, cuerpo: object, clave = crypto.randomUUID() as string) =>
      firstValueFrom(http.post<EstadoAtencion>(`/api/citas/${id}/atencion`, cuerpo, {
        headers: { 'X-Usuario-Id': 'USR-MED-01', 'Idempotency-Key': clave },
      }));
    /** CIT-0050 (PROF-01, confirmada): secretaría registra la llegada y entra el médico. */
    const llegaPaciente = async () => {
      await mover('CIT-0050', 'llego');
      await entrar('medico');
    };

    it('solo una cita en Llegó y sin nota puede registrarse', async () => {
      await entrar('medico');
      expect(await estado('CIT-0050')).toEqual(jasmine.objectContaining({ estado: 'confirmada', puedeRegistrar: false, atencion: null }));
      await entrar('secretaria');
      await llegaPaciente();
      expect(await estado('CIT-0050')).toEqual(jasmine.objectContaining({
        citaId: 'CIT-0050', pacienteId: jasmine.any(String), estado: 'llego', version: 2, puedeRegistrar: true, atencion: null,
      }));
    });

    it('guardar cierra la cita como atendida, deja la nota y la suma a la ficha', async () => {
      await llegaPaciente();
      const r = await registrar('CIT-0050', { version: 2, ...NOTA });
      expect(r.estado).toBe('atendida');
      expect(r.puedeRegistrar).toBeFalse();
      expect(r.atencion).toEqual(jasmine.objectContaining({
        citaId: 'CIT-0050', profesionalId: 'PROF-01', ...NOTA, datosFicticios: true, fuente: 'simulada',
      }));
      const ag = await firstValueFrom(http.get<Agenda>('/api/medicos/me/agenda', { params: { fecha: '2026-12-16', centroId: 'CEN-01' } }));
      expect(ag.citas.find((c) => c.id === 'CIT-0050')?.estado).toBe('atendida');
      const ficha = await firstValueFrom(http.get<FichaClinicaDemo>(`/api/pacientes/${r.pacienteId}/ficha`));
      expect(ficha.visitasRegistradas?.map((v) => v.citaId)).toEqual(['CIT-0050']);
    });

    it('el reintento con la misma clave devuelve la misma nota; una segunda nota es 409', async () => {
      await llegaPaciente();
      const clave = crypto.randomUUID();
      const primera = await registrar('CIT-0050', { version: 2, ...NOTA }, clave);
      expect(await registrar('CIT-0050', { version: 2, ...NOTA }, clave)).toEqual(primera);
      const e = await fallo(registrar('CIT-0050', { version: 3, ...NOTA }));
      expect(e.status).toBe(409);
    });

    it('valida versión y campos obligatorios', async () => {
      await llegaPaciente();
      expect((await fallo(registrar('CIT-0050', { version: 1, ...NOTA }))).status).toBe(409);
      expect((await fallo(registrar('CIT-0050', { version: 2, ...NOTA, hallazgos: '  ' }))).status).toBe(400);
      expect((await fallo(registrar('CIT-0050', { version: 2, ...NOTA, motivo: 'x'.repeat(1001) }))).status).toBe(400);
    });

    it('secretaría, jefatura y otro médico reciben 403', async () => {
      await mover('CIT-0050', 'llego');
      expect((await fallo(estado('CIT-0050'))).status).toBe(403);
      await entrar('jefatura');
      expect((await fallo(estado('CIT-0050'))).status).toBe(403);
      await entrar('medico');
      // CIT-0002 es de PROF-02.
      expect((await fallo(estado('CIT-0002'))).status).toBe(403);
    });
  });

  describe('búsqueda de citas (FE-11, BE-12 v1.3 propuesto, solo desarrollo)', () => {
    const buscar = (q: string, extra: Record<string, string> = {}) =>
      firstValueFrom(http.get<PaginaCitas>('/api/citas/buscar', { params: { q, ...extra } }));

    it('busca por código PAC parcial, sin distinguir mayúsculas, con los datos de la cita', async () => {
      const r = await buscar('pac-19');
      expect(r.total).toBeGreaterThan(0);
      expect(r.citas.every((x) => x.pacienteId.startsWith('PAC-19'))).toBeTrue();
      expect(r.citas[0]).toEqual(jasmine.objectContaining({
        id: jasmine.any(String), pacienteNombreCompleto: jasmine.any(String), inicio: jasmine.any(String),
        profesional: jasmine.objectContaining({ profesionalId: jasmine.any(String) }),
        especialidad: jasmine.objectContaining({ valor: jasmine.any(String) }),
        centro: jasmine.objectContaining({ nombre: jasmine.any(String) }), estado: jasmine.any(String),
      }));
      // Orden del servidor: inicio ascendente.
      const inicios = r.citas.map((x) => x.inicio);
      expect([...inicios].sort()).toEqual(inicios);
    });

    it('busca por nombre o apellido ignorando tildes y pagina', async () => {
      const nombre = (await buscar('PAC-191')).citas[0].pacienteNombreCompleto!;
      const apellido = nombre.split(' ')[1];
      const r = await buscar(apellido.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), { tamanoPagina: '2' });
      expect(r.citas.length).toBeLessThanOrEqual(2);
      expect(r.citas.some((x) => x.pacienteNombreCompleto?.includes(apellido))).toBeTrue();
      if (r.total > 2) {
        const p2 = await buscar(apellido, { tamanoPagina: '2', pagina: '2' });
        expect(p2.pagina).toBe(2);
        expect(p2.citas[0].id).not.toBe(r.citas[0].id);
      }
    });

    it('el médico solo recibe sus propias citas; jefatura recibe 403; sin letras ni dígitos es 400', async () => {
      await entrar('medico');
      const r = await buscar('PAC', { tamanoPagina: '100' });
      expect(r.total).toBeGreaterThan(0);
      expect(r.citas.every((x) => x.profesional.profesionalId === 'PROF-01')).toBeTrue();
      expect((await fallo(buscar('--'))).status).toBe(400);
      await entrar('jefatura');
      expect((await fallo(buscar('PAC'))).status).toBe(403);
    });
  });
});
