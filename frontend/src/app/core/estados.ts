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
