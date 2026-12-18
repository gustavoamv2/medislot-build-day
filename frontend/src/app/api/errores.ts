import { HttpErrorResponse } from '@angular/common/http';
import type { ProblemDetails } from './modelos';

export interface ErrorVisible {
  titulo: string;
  detalle: string;
  correlationId: string | null;
}

function esProblema(cuerpo: unknown): cuerpo is ProblemDetails {
  return typeof cuerpo === 'object' && cuerpo !== null && 'title' in cuerpo && 'detail' in cuerpo;
}

/** Traduce cualquier fallo a un mensaje en español apto para pantalla. */
export function describirError(error: unknown): ErrorVisible {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return {
        titulo: 'Sin conexión con el servidor',
        detalle: 'Revisa la conexión y vuelve a intentarlo.',
        correlationId: null,
      };
    }
    if (esProblema(error.error)) {
      const { title, detail, correlationId } = error.error;
      return { titulo: title, detalle: detail, correlationId: correlationId ?? null };
    }
    if (error.status === 401) {
      return { titulo: 'Sesión terminada', detalle: 'Vuelve a iniciar sesión para continuar.', correlationId: null };
    }
    if (error.status === 403) {
      return {
        titulo: 'Sin permiso',
        detalle: 'Tu perfil no tiene acceso a esta información. Si lo necesitas, pídelo a la jefatura.',
        correlationId: null,
      };
    }
  }
  return {
    titulo: 'No se pudo completar la operación',
    detalle: 'Vuelve a intentarlo. Si continúa, avisa a soporte.',
    correlationId: null,
  };
}
