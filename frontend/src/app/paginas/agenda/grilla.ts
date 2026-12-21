import type { Catalogos, Cita } from '../../api/modelos';
import { horaEnZona } from '../../core/fechas';

export interface Columna {
  profesionalId: string;
  /** Nombre visible (FE-14): de la cita en modo clínico o del catálogo; null si el servidor no lo entrega. */
  nombre: string | null;
  boxes: string;
  especialidad: string;
  /** Nombre de origen, solo si difiere del oficial N231. */
  alias: string | null;
  /** Una celda por hora. Puede tener varias citas: la cancelada y su reemplazo. */
  celdas: Cita[][];
}

export interface Grilla {
  horas: string[];
  columnas: Columna[];
}

const unicos = (valores: string[]) => [...new Set(valores)].sort();

export function aliasVisible({ valor, alias }: Cita['especialidad']): string | null {
  return alias.toLocaleLowerCase('es') === valor.toLocaleLowerCase('es') ? null : alias;
}

export function armarGrilla(citas: Cita[], zona: string, profesionales: Catalogos['profesionales'] = []): Grilla {
  const hora = (c: Cita) => horaEnZona(c.inicio, zona);
  const horas = unicos(citas.map(hora));
  const columnas = unicos(citas.map((c) => c.profesionalId)).map((profesionalId) => {
    const propias = citas.filter((c) => c.profesionalId === profesionalId);
    const { especialidad } = propias[0];
    const nombre = propias.find((c) => c.profesional?.nombreCompleto)?.profesional?.nombreCompleto
      ?? profesionales.find((p) => p.id === profesionalId)?.nombreCompleto ?? null;
    return {
      profesionalId,
      nombre,
      boxes: unicos(propias.map((c) => c.boxId)).join(', '),
      especialidad: especialidad.valor,
      alias: aliasVisible(especialidad),
      celdas: horas.map((h) => propias.filter((c) => hora(c) === h)),
    };
  });
  return { horas, columnas };
}
