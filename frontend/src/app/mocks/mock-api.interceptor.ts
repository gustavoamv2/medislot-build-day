import { HttpErrorResponse, HttpResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { delay, of, switchMap, throwError, timer } from 'rxjs';
import type {
  Agenda, Catalogos, Cita, Cupo, EstadoCita, Oferta, ProblemDetails, Reloj, Reportes, TransicionRequest,
  TransicionResponse, Usuario, ListaEspera, AtencionRegistrada, EstadoAtencion, RegistroAtencion, PaginaCitas, CitaBusqueda, PacienteEnEspera, Credenciales, Rol, SesionUsuario,
} from '../api/modelos';
import { LIMITES_ATENCION } from '../api/modelos';
import * as clinica from './clinica-simulada';
import datos from './fixtures.json';

/**
 * Mock de desarrollo del contrato v1. Solo lo incluye environment.development.ts.
 * Imita lo mínimo para usar la pantalla: lecturas desde data/ y cambios de estado en memoria.
 * Las reglas que repite (R1, R2) no son evidencia de que el backend las cumpla.
 * Toda operación sin simular responde 501 para que nunca parezca un resultado real.
 */
const fixtures = datos as unknown as {
  reloj: Reloj;
  usuarios: Usuario[];
  catalogos: Catalogos;
  citas: Cita[];
  listaEspera: Omit<PacienteEnEspera, 'paciente'>[];
  historial: { pacienteId: string; fecha: string; estado: string }[];
};

const LATENCIA_MS = 120;
const ANTELACION_MINIMA_MS = 60 * 60_000;
const ACCIONES: Record<EstadoCita, EstadoCita[]> = {
  agendada: ['confirmada', 'cancelada', 'no_asistio'],
  confirmada: ['llego', 'cancelada', 'no_asistio'],
  llego: ['atendida'],
  atendida: [],
  cancelada: [],
  no_asistio: [],
};

let citas: Cita[] = [];
let cupos: Cupo[] = [];
let cancelacionesTardias = new Set<string>();
let respuestas = new Map<string, { huella: string; respuesta: unknown }>();
let sesionActiva: SesionUsuario | null = null;
let atenciones = new Map<string, AtencionRegistrada>();

/** Vuelve a los datos originales. Recargar la página tiene el mismo efecto. */
export function reiniciarMocks(): void {
  citas = structuredClone(fixtures.citas);
  cupos = [];
  cancelacionesTardias = new Set();
  respuestas = new Map();
  sesionActiva = null;
  atenciones = new Map();
}
reiniciarMocks();

class Problema {
  constructor(
    readonly status: number,
    readonly codigo: string,
    readonly title: string,
    readonly detail: string,
  ) {}
}

function requerir(req: HttpRequest<unknown>, ...nombres: string[]): string[] {
  return nombres.map((nombre) => {
    const valor = req.params.get(nombre);
    if (!valor) {
      throw new Problema(
        400, 'ENTRADA_INVALIDA', 'Entrada inválida', 'Falta un parámetro obligatorio o su formato no es válido.',
      );
    }
    return valor;
  });
}

function exigirEstado(estado: string | null): void {
  if (estado !== null && !(estado in ACCIONES)) {
    throw new Problema(400, 'ESTADO_INVALIDO', 'Entrada inválida', 'El estado de cita no existe.');
  }
}

function contarPorEstado(visibles: Cita[]): Agenda['totales'] {
  const totales = { agendada: 0, confirmada: 0, llego: 0, atendida: 0, cancelada: 0, no_asistio: 0 };
  for (const c of visibles) totales[c.estado]++;
  return totales;
}

function agenda(req: HttpRequest<unknown>): Agenda {
  const [fecha, centroId] = requerir(req, 'fecha', 'centroId');
  exigirEstado(req.params.get('estado'));
  const coincide = (filtro: string, valor: string) => (req.params.get(filtro) ?? valor) === valor;
  const visibles = citas.filter(
    (c) =>
      c.inicio.startsWith(fecha) &&
      c.centroId === centroId &&
      coincide('profesionalId', c.profesionalId) &&
      coincide('boxId', c.boxId) &&
      coincide('especialidadCodigo', c.especialidad.codigo) &&
      coincide('estado', c.estado),
  );
  return { ahora: fixtures.reloj.ahora, citas: visibles, totales: contarPorEstado(visibles) };
}

/* ---- Gestión clínica simulada (FE-07): mismas reglas de acceso que el servidor clínico de Codex ---- */

/** Secretaría y médico reciben identidad, médico tratante y origen; jefatura no recibe identidades. */
function enriquecer(c: Cita): Cita {
  if (sesionActiva?.rol !== 'secretaria' && sesionActiva?.rol !== 'medico') return c;
  // Las citas importadas del desafío no tienen evento de creación: no se inventa fecha ni autor.
  return {
    ...c, paciente: clinica.identidad(c.pacienteId), profesional: clinica.profesional(c.profesionalId),
    origen: { tipo: 'importada', creadaEn: null, creadaPor: null },
    accionesPermitidas: sesionActiva.rol === 'medico' ? [] : c.accionesPermitidas,
  };
}

function agendaVisible(req: HttpRequest<unknown>, soloPropias: boolean): Agenda {
  const base = agenda(req);
  const propio = sesionActiva?.profesionalId;
  const citasVisibles = (soloPropias || sesionActiva?.rol === 'medico')
    ? base.citas.filter((c) => c.profesionalId === propio) : base.citas;
  return { ...base, citas: citasVisibles.map(enriquecer), totales: contarPorEstado(citasVisibles) };
}

function accesoPaciente(id: string): boolean {
  if (!sesionActiva) return false;
  const centros = sesionActiva.centros.map((c) => c.id);
  if (sesionActiva.rol === 'secretaria') {
    return citas.some((c) => c.pacienteId === id && centros.includes(c.centroId))
      || fixtures.listaEspera.some((p) => p.pacienteId === id && centros.includes(p.centroId));
  }
  if (sesionActiva.rol === 'medico') {
    return citas.some((c) => c.pacienteId === id && c.profesionalId === sesionActiva!.profesionalId
      && c.estado !== 'cancelada' && c.estado !== 'no_asistio');
  }
  return false;
}

function paciente(id: string, recurso: string): unknown {
  if (!accesoPaciente(id) || (recurso === 'ficha' && sesionActiva?.rol !== 'medico')) {
    throw new Problema(403, 'ACCESO_DENEGADO', 'Sin permiso', 'Paciente fuera del ámbito de atención autorizado.');
  }
  if (recurso === 'ficha') {
    const visitasRegistradas = [...atenciones.values()]
      .filter((a) => citas.some((c) => c.id === a.citaId && c.pacienteId === id));
    return { ...clinica.ficha(id), visitasRegistradas };
  }
  if (recurso === 'resumen') {
    return clinica.resumen(id, citas.find((c) => c.pacienteId === id)?.tipoIdentificador ?? null);
  }
  const asistencias = fixtures.historial.filter((h) => h.pacienteId === id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .map((h) => ({ fecha: h.fecha, estado: h.estado, fuente: 'original' as const }));
  return { pacienteId: id, asistencias };
}

/* ---- Registro de atención (FE-09): propuesta BE-11 de HANDOFF-CLINICAL.md, aún fuera del contrato ---- */

function citaDelMedico(id: string): Cita {
  const cita = citas.find((c) => c.id === id);
  if (!cita || sesionActiva?.rol !== 'medico' || cita.profesionalId !== sesionActiva.profesionalId) {
    throw new Problema(403, 'ACCESO_DENEGADO', 'Sin permiso', 'Solo el médico de la cita puede registrar su atención.');
  }
  return cita;
}

function estadoAtencion(cita: Cita): EstadoAtencion {
  const atencion = atenciones.get(cita.id) ?? null;
  return {
    citaId: cita.id, pacienteId: cita.pacienteId, estado: cita.estado, version: cita.version,
    puedeRegistrar: cita.estado === 'llego' && !atencion, atencion,
  };
}

function registrarAtencion(id: string, cuerpo: Partial<RegistroAtencion>): EstadoAtencion {
  const cita = citaDelMedico(id);
  for (const campo of ['motivo', 'hallazgos', 'resultado'] as const) {
    const valor = cuerpo[campo]?.trim() ?? '';
    if (!valor || valor.length > LIMITES_ATENCION[campo]) {
      throw new Problema(400, 'ENTRADA_INVALIDA', 'Entrada inválida', `Revisa el campo ${campo}.`);
    }
  }
  if ((cuerpo.observaciones?.length ?? 0) > LIMITES_ATENCION.observaciones) {
    throw new Problema(400, 'ENTRADA_INVALIDA', 'Entrada inválida', 'Revisa el campo observaciones.');
  }
  if (atenciones.has(id) || cita.estado !== 'llego' || cita.version !== cuerpo.version) {
    throw new Problema(409, 'ATENCION_NO_REGISTRABLE', 'La cita cambió', 'Esta cita ya no admite registrar la atención. Revisa su estado actual.');
  }
  const cerrada: Cita = { ...cita, estado: 'atendida', accionesPermitidas: ACCIONES.atendida, version: cita.version + 1 };
  citas = citas.map((c) => (c.id === id ? cerrada : c));
  atenciones.set(id, {
    citaId: id, profesionalId: cita.profesionalId, profesionalNombre: clinica.profesional(cita.profesionalId).nombreCompleto ?? '',
    actorId: sesionActiva!.usuarioId, registradaEn: fixtures.reloj.ahora,
    motivo: cuerpo.motivo!.trim(), hallazgos: cuerpo.hallazgos!.trim(), resultado: cuerpo.resultado!.trim(),
    observaciones: cuerpo.observaciones?.trim() || null, datosFicticios: true, fuente: 'simulada',
  });
  return estadoAtencion(cerrada);
}

/* ---- Búsqueda de pacientes (FE-11): propuesta enviada a Codex, aún fuera del contrato ---- */

const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** BE-12 (v1.3 propuesto): alcance por centro de la sesión; el médico, solo su PROF. Orden: inicio ascendente. */
function buscarCitas(req: HttpRequest<unknown>): PaginaCitas {
  const q = (req.params.get('q') ?? '').trim();
  if (!/[\p{L}\p{N}]/u.test(q) || q.length > 120) {
    throw new Problema(400, 'BUSQUEDA_INVALIDA', 'Entrada inválida', 'Escribe un nombre, apellido o código PAC.');
  }
  const pagina = Number(req.params.get('pagina') ?? 1);
  const tamanoPagina = Number(req.params.get('tamanoPagina') ?? 20);
  if (!Number.isInteger(pagina) || pagina < 1 || !Number.isInteger(tamanoPagina) || tamanoPagina < 1 || tamanoPagina > 100) {
    throw new Problema(400, 'PAGINA_INVALIDA', 'Entrada inválida', 'Página inválida.');
  }
  const centroId = req.params.get('centroId') ?? sesionActiva!.centros[0]?.id;
  if (!sesionActiva!.centros.some((c) => c.id === centroId)) throw new Problema(403, 'ACCESO_DENEGADO', 'Acceso denegado', 'No tienes permiso para acceder a este recurso.');
  const buscado = normalizar(q);
  const todas = citas
    .filter((c) => c.centroId === centroId && (sesionActiva!.rol !== 'medico' || c.profesionalId === sesionActiva!.profesionalId))
    .map((c) => ({ c, nombre: clinica.identidad(c.pacienteId).nombreCompleto }))
    .filter(({ c, nombre }) => normalizar(c.pacienteId).includes(buscado) || (nombre && normalizar(nombre).includes(buscado)))
    .sort((x, y) => x.c.inicio.localeCompare(y.c.inicio) || x.c.id.localeCompare(y.c.id))
    .map(({ c, nombre }): CitaBusqueda => ({
      id: c.id, pacienteId: c.pacienteId, pacienteNombreCompleto: nombre, inicio: c.inicio, fin: c.fin, estado: c.estado,
      profesional: clinica.profesional(c.profesionalId), especialidad: c.especialidad,
      centro: { id: c.centroId, nombre: fixtures.catalogos.centros.find((x) => x.id === c.centroId)?.nombre ?? c.centroId },
    }));
  return { pagina, tamanoPagina, total: todas.length, citas: todas.slice((pagina - 1) * tamanoPagina, pagina * tamanoPagina) };
}

function periodo(req: HttpRequest<unknown>): [string, string, string] {
  const [desde, hasta, centroId] = requerir(req, 'desde', 'hasta', 'centroId');
  if (desde > hasta) throw new Problema(400, 'PERIODO_INVALIDO', 'Entrada inválida', 'Período inválido.');
  return [desde, hasta, centroId];
}

/** Sin ofertas simuladas no hay recuperaciones; el reloj fijo tampoco deja vencer cupos. */
function reporte(req: HttpRequest<unknown>): Reportes {
  const [desde, hasta, centroId] = periodo(req);
  const codigo = req.params.get('especialidadCodigo');
  const cohorte = citas.filter(
    (c) =>
      c.centroId === centroId &&
      c.inicio.slice(0, 10) >= desde &&
      c.inicio.slice(0, 10) <= hasta &&
      (!codigo || c.especialidad.codigo === codigo),
  );
  const liberados = cupos.filter((cupo) => cohorte.some((c) => c.id === cupo.citaOrigenId));
  const tasa = (total: number) => (total ? 0 : null);
  const especialidades = new Map(cohorte.map((c) => [c.especialidad.codigo, c.especialidad]));
  const citasPorEstado = contarPorEstado(cohorte);
  return {
    liberados: liberados.length,
    recuperados: 0,
    tasaRecuperacion: tasa(liberados.length),
    horasRecuperadas: 0,
    tiempoPromedioRecuperacionMin: null,
    ofertasPromedioPorRecuperacion: null,
    cancelacionesTardias: cohorte.filter((c) => cancelacionesTardias.has(c.id)).length,
    inasistencias: citasPorEstado.no_asistio,
    cuposVencidos: 0,
    recuperacionPorEspecialidad: [...especialidades.values()]
      .sort((a, b) => a.valor.localeCompare(b.valor, 'es'))
      .map((especialidad) => {
        const total = liberados.filter((c) => c.especialidad.codigo === especialidad.codigo).length;
        return { especialidad, liberados: total, recuperados: 0, tasaRecuperacion: tasa(total) };
      }),
    citasPorEstado,
  };
}

function historialOfertas(req: HttpRequest<unknown>): Oferta[] {
  periodo(req);
  return [];
}

function listarCupos(req: HttpRequest<unknown>): Cupo[] {
  const [fecha, centroId] = requerir(req, 'fecha', 'centroId');
  return cupos.filter((c) => c.inicio.startsWith(fecha) && c.centroId === centroId);
}

function transicionar(id: string, { destino, version }: TransicionRequest): TransicionResponse {
  exigirEstado(destino);
  const indice = citas.findIndex((c) => c.id === id);
  if (indice < 0) {
    throw new Problema(404, 'CITA_NO_ENCONTRADA', 'Cita no encontrada', `No existe la cita ${id}.`);
  }
  const actual = citas[indice];
  if (actual.version !== version) {
    throw new Problema(
      409, 'VERSION_DESACTUALIZADA', 'La cita cambió', 'Otra persona modificó esta cita. Revisa su estado actual.',
    );
  }
  if (!ACCIONES[actual.estado].includes(destino)) {
    throw new Problema(
      409, 'TRANSICION_INVALIDA', 'Cambio no permitido', `Una cita ${actual.estado} no puede pasar a ${destino}.`,
    );
  }

  const ahora = fixtures.reloj.ahora;
  const conAntelacion = Date.parse(actual.inicio) - Date.parse(ahora) >= ANTELACION_MINIMA_MS;
  const cupoLiberado: Cupo | null =
    destino === 'cancelada' && conAntelacion
      ? {
          id: `CUP-${id}`,
          citaOrigenId: id,
          inicio: actual.inicio,
          fin: actual.fin,
          centroId: actual.centroId,
          especialidad: actual.especialidad,
          profesionalId: actual.profesionalId,
          boxId: actual.boxId,
          estadoGestion: 'libre',
          liberadoEn: ahora,
          ofertaPendiente: null,
          citaRecuperadaId: null,
        }
      : null;
  const cita: Cita = {
    ...actual,
    estado: destino,
    accionesPermitidas: ACCIONES[destino],
    version: version + 1,
    cupoId: cupoLiberado?.id ?? null,
  };
  citas = citas.map((c, i) => (i === indice ? cita : c));
  if (cupoLiberado) cupos = [...cupos, cupoLiberado];
  else if (destino === 'cancelada') cancelacionesTardias.add(id);
  return {
    cita,
    cupoLiberado,
    motivoNoLiberacion:
      destino === 'cancelada' && !cupoLiberado ? 'Faltaban menos de 60 minutos para la cita.' : null,
  };
}

/** Misma clave, actor y contenido: mismo resultado. Con otro contenido: 409. */
function idempotente<T>(req: HttpRequest<unknown>, ejecutar: () => T): T {
  const actor = req.headers.get('X-Usuario-Id');
  const clave = req.headers.get('Idempotency-Key');
  if (!actor || !clave) {
    throw new Problema(
      400, 'ENCABEZADO_REQUERIDO', 'Entrada inválida', 'Falta X-Usuario-Id o Idempotency-Key.',
    );
  }
  const huella = JSON.stringify([req.url, actor, req.body]);
  const previa = respuestas.get(clave);
  if (previa && previa.huella !== huella) {
    throw new Problema(
      409, 'IDEMPOTENCIA_CONFLICTO', 'Solicitud repetida', 'La clave ya se usó con otro contenido.',
    );
  }
  if (previa) return previa.respuesta as T;
  const respuesta = ejecutar();
  respuestas.set(clave, { huella, respuesta });
  return respuesta;
}

function resolver(req: HttpRequest<unknown>): unknown {
  const transicion = /^\/api\/citas\/([^/]+)\/transiciones$/.exec(req.url);
  if (transicion && req.method === 'POST') {
    return idempotente(req, () =>
      transicionar(decodeURIComponent(transicion[1]), req.body as TransicionRequest),
    );
  }
  const atencion = /^\/api\/citas\/([^/]+)\/atencion$/.exec(req.url);
  if (atencion) {
    const id = decodeURIComponent(atencion[1]);
    if (req.method === 'GET') return estadoAtencion(citaDelMedico(id));
    if (req.method === 'POST') return idempotente(req, () => registrarAtencion(id, req.body as Partial<RegistroAtencion>));
  }
  const dePaciente = /^\/api\/pacientes\/([^/]+)\/(resumen|asistencias|ficha)$/.exec(req.url);
  if (req.method === 'GET' && dePaciente) return paciente(decodeURIComponent(dePaciente[1]), dePaciente[2]);
  switch (`${req.method} ${req.url}`) {
    // BE-18: el mock no inventa avisos; solo responde vacío para que la campana funcione sin servidor.
    case 'GET /api/notificaciones/resumen':
      return { total: 0, noLeidas: 0 };
    case 'GET /api/notificaciones':
      return { pagina: Number(req.params.get('pagina') ?? 1), tamanoPagina: Number(req.params.get('tamanoPagina') ?? 20), total: 0, notificaciones: [] };
    case 'GET /api/citas/buscar':
      return buscarCitas(req);
    case 'GET /api/secretarias':
      return fixtures.usuarios;
    case 'GET /api/catalogos':
      return fixtures.catalogos;
    case 'GET /api/sistema/reloj':
      return fixtures.reloj;
    case 'GET /api/agenda':
      return agendaVisible(req, false);
    case 'GET /api/medicos/me/agenda':
      return agendaVisible(req, true);
    case 'GET /api/cupos':
      return listarCupos(req);
    case 'GET /api/reportes/cupos':
      return reporte(req);
    case 'GET /api/lista-espera': {
      const [centroId] = requerir(req, 'centroId');
      const pacientes = fixtures.listaEspera.filter((p) => p.centroId === centroId)
        .map((p) => ({ ...p, paciente: sesionActiva ? clinica.identidad(p.pacienteId) : null }));
      return { centroId, pacientes } satisfies ListaEspera;
    }
    case 'GET /api/ofertas':
      return historialOfertas(req);
    default:
      throw new Problema(
        501, 'MOCK_NO_IMPLEMENTADO', 'Operación no simulada',
        `Los datos de prueba no incluyen ${req.method} ${req.url}.`,
      );
  }
}

/*
 * Sesión simulada (FE-06). Perfiles y contraseña son valores de prueba de desarrollo, no credenciales:
 * el servidor real definirá los suyos. La sesión vive en memoria, como la cookie de una pestaña.
 */
export const CONTRASENA_DEMO = 'demo';
const PERFILES: Record<string, SesionUsuario> = {
  'secretaria.demo': {
    usuarioId: 'USR-SEC-01', nombreCompleto: 'Secretaria demo', rol: 'secretaria',
    centros: [{ id: 'CEN-01', nombre: 'Centro ficticio 1' }], profesionalId: null,
    permisos: ['agenda:read', 'agenda:write', 'ofertas:write', 'recordatorios:write', 'paciente:read', 'demo:reset'],
  },
  'medico.demo': {
    usuarioId: 'USR-MED-01', nombreCompleto: 'Médico demo', rol: 'medico',
    centros: [{ id: 'CEN-01', nombre: 'Centro ficticio 1' }], profesionalId: 'PROF-01',
    permisos: ['agenda:read', 'paciente:read', 'ficha:read'],
  },
  'jefatura.demo': {
    usuarioId: 'USR-JEF-01', nombreCompleto: 'Jefatura demo', rol: 'jefatura',
    centros: [{ id: 'CEN-01', nombre: 'Centro ficticio 1' }], profesionalId: null,
    permisos: ['reportes:read', 'ofertas:read'],
  },
};

/** Para pruebas: deja abierta la sesión de un perfil, como si hubiera ingresado. */
export function sesionDePrueba(perfil: Rol, cambios: Partial<SesionUsuario> = {}): SesionUsuario {
  sesionActiva = { ...PERFILES[`${perfil}.demo`], ...cambios };
  return sesionActiva;
}

/** Perfiles por ruta, como la lista del servidor clínico; el resto del API es de secretaría. */
const ACCESO: [RegExp, Rol[]][] = [
  [/^\/api\/(catalogos|sistema\/reloj)$/, ['secretaria', 'medico', 'jefatura']],
  [/^\/api\/agenda$/, ['secretaria', 'medico']],
  [/^\/api\/medicos\/me\/agenda$/, ['medico']],
  [/^\/api\/pacientes\//, ['secretaria', 'medico']],
  [/^\/api\/citas\/buscar$/, ['secretaria', 'medico']],
  [/^\/api\/notificaciones/, ['medico']],
  [/^\/api\/citas\/[^/]+\/atencion$/, ['medico']],
  [/^\/api\/reportes\//, ['jefatura']],
  [/^\/api\/ofertas$/, ['jefatura', 'secretaria']],
];

function autenticar(req: HttpRequest<unknown>): { status: number; body: unknown } | null {
  switch (`${req.method} ${req.url}`) {
    case 'POST /api/auth/login': {
      const { usuario, contrasena } = (req.body ?? {}) as Partial<Credenciales>;
      const perfil = usuario ? PERFILES[usuario] : undefined;
      if (!perfil || contrasena !== CONTRASENA_DEMO) {
        throw new Problema(401, 'CREDENCIALES_INVALIDAS', 'No autenticado', 'Usuario o contraseña incorrectos.');
      }
      sesionActiva = perfil;
      return { status: 200, body: perfil };
    }
    case 'POST /api/auth/logout':
      sesionActiva = null;
      return { status: 204, body: null };
  }
  if (!sesionActiva) throw new Problema(401, 'SIN_SESION', 'Sin sesión', 'Inicia sesión para continuar.');
  if (req.url === '/api/auth/me') return { status: 200, body: sesionActiva };

  const { rol, permisos } = sesionActiva;
  const regla = ACCESO.find(([patron]) => patron.test(req.url));
  const permitido = req.url.startsWith('/api/demo/')
    ? permisos.includes('demo:reset')
    : (regla?.[1] ?? ['secretaria']).includes(rol);
  if (!permitido) {
    throw new Problema(403, 'SIN_PERMISO', 'Sin permiso', 'Tu perfil no tiene acceso a esta información.');
  }
  return null;
}

export const mockApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  try {
    const acceso = autenticar(req);
    if (acceso) {
      return of(new HttpResponse({ status: acceso.status, url: req.url, body: acceso.body })).pipe(delay(LATENCIA_MS));
    }
    return of(new HttpResponse({ status: 200, url: req.url, body: resolver(req) })).pipe(delay(LATENCIA_MS));
  } catch (e) {
    if (!(e instanceof Problema)) throw e;
    const error: ProblemDetails = { ...e, correlationId: `mock-${crypto.randomUUID()}` };
    const respuesta = new HttpErrorResponse({ status: e.status, url: req.url, error });
    return timer(LATENCIA_MS).pipe(switchMap(() => throwError(() => respuesta)));
  }
};
