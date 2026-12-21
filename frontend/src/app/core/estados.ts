import type { EstadoCita, EstadoCupo, RespuestaOferta } from '../api/modelos';

/** Etiquetas de pantalla; los códigos del contrato no cambian. El orden es el del flujo. */
export const ESTADOS_CITA: readonly { codigo: EstadoCita; etiqueta: string }[] = [
  { codigo: 'agendada', etiqueta: 'Agendada' },
  { codigo: 'confirmada', etiqueta: 'Confirmada' },
  { codigo: 'llego', etiqueta: 'Llegó' },
  { codigo: 'atendida', etiqueta: 'Atendida' },
  { codigo: 'cancelada', etiqueta: 'Cancelada' },
  { codigo: 'no_asistio', etiqueta: 'No asistió' },
];

export function etiquetaEstado(codigo: EstadoCita): string {
  return ESTADOS_CITA.find((e) => e.codigo === codigo)?.etiqueta ?? codigo;
}

export interface AccionCita {
  destino: EstadoCita;
  texto: string;
  /** Si existe, se pide confirmar y se muestra este texto. */
  confirmacion?: string;
}

/** Textos de cada acción. Cuáles se ofrecen lo decide el servidor con accionesPermitidas. */
/**
 * Acciones que la secretaría ofrece en su agenda (FE-16). Finalizar la atención es del médico
 * (Registrar y finalizar atención, según puedeRegistrar). El servidor sigue siendo la autoridad.
 */
export const ACCIONES_SECRETARIA: readonly EstadoCita[] = ['confirmada', 'llego', 'cancelada', 'no_asistio'];

export const ACCIONES_CITA: readonly AccionCita[] = [
  { destino: 'confirmada', texto: 'Confirmar cita' },
  { destino: 'llego', texto: 'Registrar llegada' },
  { destino: 'atendida', texto: 'Marcar como atendida' },
  {
    destino: 'cancelada',
    texto: 'Cancelar cita',
    confirmacion: 'No se puede deshacer. Al terminar verás si se liberó un cupo.',
  },
  {
    destino: 'no_asistio',
    texto: 'Registrar inasistencia',
    confirmacion: 'No se puede deshacer y no libera un cupo.',
  },
];

const ESTADOS_CUPO: Record<EstadoCupo, string> = {
  libre: 'Por ofrecer',
  ofrecido: 'Oferta en curso',
  recuperado: 'Recuperado',
  perdido: 'Perdido',
};

export function etiquetaCupo(codigo: EstadoCupo): string {
  return ESTADOS_CUPO[codigo] ?? codigo;
}

export const RESPUESTAS_OFERTA: readonly { codigo: RespuestaOferta; etiqueta: string; efecto: string }[] = [
  { codigo: 'acepto', etiqueta: 'Aceptó', efecto: 'Se creará su cita en este horario.' },
  { codigo: 'rechazo', etiqueta: 'Rechazó', efecto: 'El cupo pasará al siguiente candidato.' },
  { codigo: 'no_contesto', etiqueta: 'No contestó', efecto: 'El cupo pasará al siguiente candidato.' },
];

export function etiquetaRespuesta(codigo: RespuestaOferta | null): string {
  return RESPUESTAS_OFERTA.find((r) => r.codigo === codigo)?.etiqueta ?? 'Pendiente';
}
