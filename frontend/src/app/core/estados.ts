import type { EstadoCita } from '../api/modelos';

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
