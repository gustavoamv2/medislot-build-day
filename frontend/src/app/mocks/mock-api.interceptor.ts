import { HttpErrorResponse, HttpResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { delay, of, throwError, timer, switchMap } from 'rxjs';
import type { Agenda, Catalogos, Cita, ProblemDetails, Reloj, Usuario } from '../api/modelos';
import datos from './fixtures.json';

/**
 * Mock de desarrollo del contrato v1. Solo lo incluye environment.development.ts.
 * Entrega lecturas generadas desde data/; no ejecuta reglas de negocio. Toda operación
 * sin simular responde 501 para que nunca parezca un resultado real.
 */
const fixtures = datos as unknown as {
  reloj: Reloj;
  usuarios: Usuario[];
  catalogos: Catalogos;
  citas: Cita[];
};

const LATENCIA_MS = 120;

class Problema {
  constructor(readonly status: number, readonly codigo: string, readonly title: string, readonly detail: string) {}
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
  const citas = fixtures.citas.filter(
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
  for (const c of citas) totales[c.estado]++;
  return { ahora: fixtures.reloj.ahora, citas, totales };
}

function resolver(req: HttpRequest<unknown>): unknown {
  switch (`${req.method} ${req.url}`) {
    case 'GET /api/secretarias':
      return fixtures.usuarios;
    case 'GET /api/catalogos':
      return fixtures.catalogos;
    case 'GET /api/sistema/reloj':
      return fixtures.reloj;
    case 'GET /api/agenda':
      return agenda(req);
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
