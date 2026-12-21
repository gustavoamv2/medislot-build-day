import type { ActorIdentidad, OrigenCita, PacienteIdentidad, ProfesionalIdentidad } from '../api/modelos';
import { ETIQUETA_ROL } from './auth.service';
import { fechaHora } from './fechas';

/** Regla FE-07: un dato ausente se dice, no se rellena. */
export const NO_DISPONIBLE = 'No disponible';

export function texto(valor: string | number | null | undefined): string {
  return valor === null || valor === undefined || valor === '' ? NO_DISPONIBLE : String(valor);
}

export function nombrePaciente(p: PacienteIdentidad | null | undefined): string {
  if (!p?.nombreCompleto) return NO_DISPONIBLE;
  return p.edad === null ? p.nombreCompleto : `${p.nombreCompleto}, ${p.edad} años`;
}

export function nombreProfesional(p: ProfesionalIdentidad | null | undefined): string {
  return texto(p?.nombreCompleto);
}

export const ORIGEN: Record<OrigenCita['tipo'], string> = {
  importada: 'Importada del registro original',
  recuperada: 'Recuperada desde un cupo liberado',
  simulada: 'Demo simulada',
};

/**
 * BE-20: «Nombre (Rol)» con la identidad que resolvió el servidor. Sin nombre se muestra el ID técnico
 * (o el ID de respaldo de una respuesta antigua); sin nada, «No disponible». Nunca el usuario actual.
 */
export function describirActor(actor: ActorIdentidad | null | undefined, idRespaldo?: string | null): string {
  if (actor?.nombreCompleto) return actor.rol ? `${actor.nombreCompleto} (${ETIQUETA_ROL[actor.rol]})` : actor.nombreCompleto;
  return texto(actor?.usuarioId ?? idRespaldo);
}

export function describirOrigen(origen: OrigenCita | null | undefined, zona: string) {
  return {
    origen: origen ? ORIGEN[origen.tipo] : NO_DISPONIBLE,
    creadaEn: origen?.creadaEn ? fechaHora(origen.creadaEn, zona) : NO_DISPONIBLE,
    creadaPor: describirActor(origen?.creadaPor),
  };
}

/** Estados del historial original del desafío (incluye "asistio", que no es un estado de cita). */
export const ESTADO_HISTORIAL: Record<string, string> = {
  asistio: 'Asistió',
  no_asistio: 'No asistió',
  cancelada: 'Cancelada',
};
