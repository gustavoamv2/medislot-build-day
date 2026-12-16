import { HttpErrorResponse, HttpResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { delay, of, switchMap, throwError, timer } from 'rxjs';
import type {
  Agenda, Catalogos, Cita, Cupo, EstadoCita, ProblemDetails, Reloj, TransicionRequest, TransicionResponse, Usuario,
} from '../api/modelos';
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
let respuestas = new Map<string, { huella: string; respuesta: unknown }>();

/** Vuelve a los datos originales. Recargar la página tiene el mismo efecto. */
export function reiniciarMocks(): void {
  citas = structuredClone(fixtures.citas);
  cupos = [];
  respuestas = new Map();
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
      throw new Problema(400, 'PARAMETRO_REQUERIDO', 'Entrada inválida', `Falta el parámetro ${nombre}.`);
    }
    return valor;
  });
}

function agenda(req: HttpRequest<unknown>): Agenda {
  const [fecha, centroId] = requerir(req, 'fecha', 'centroId');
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
  const totales: Agenda['totales'] = {
    agendada: 0, confirmada: 0, llego: 0, atendida: 0, cancelada: 0, no_asistio: 0,
  };
  for (const c of visibles) totales[c.estado]++;
  return { ahora: fixtures.reloj.ahora, citas: visibles, totales };
}

function listarCupos(req: HttpRequest<unknown>): Cupo[] {
  const [fecha, centroId] = requerir(req, 'fecha', 'centroId');
  return cupos.filter((c) => c.inicio.startsWith(fecha) && c.centroId === centroId);
}

function transicionar(id: string, { destino, version }: TransicionRequest): TransicionResponse {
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
  switch (`${req.method} ${req.url}`) {
    case 'GET /api/secretarias':
      return fixtures.usuarios;
    case 'GET /api/catalogos':
      return fixtures.catalogos;
    case 'GET /api/sistema/reloj':
      return fixtures.reloj;
    case 'GET /api/agenda':
      return agenda(req);
    case 'GET /api/cupos':
      return listarCupos(req);
    default:
      throw new Problema(
        501, 'MOCK_NO_IMPLEMENTADO', 'Operación no simulada',
        `Los datos de prueba no incluyen ${req.method} ${req.url}.`,
      );
  }
}

export const mockApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  try {
    return of(new HttpResponse({ status: 200, url: req.url, body: resolver(req) })).pipe(delay(LATENCIA_MS));
  } catch (e) {
    if (!(e instanceof Problema)) throw e;
    const error: ProblemDetails = { ...e, correlationId: `mock-${crypto.randomUUID()}` };
    const respuesta = new HttpErrorResponse({ status: e.status, url: req.url, error });
    return timer(LATENCIA_MS).pipe(switchMap(() => throwError(() => respuesta)));
  }
};
