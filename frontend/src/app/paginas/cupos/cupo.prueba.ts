import type { Candidatos, Cupo, Oferta } from '../../api/modelos';

export function ofertaDePrueba(cambios: Partial<Oferta> = {}): Oferta {
  return {
    id: 'OF-1', cupoId: 'CUPO-1', pacienteId: 'PAC-022', actorId: 'U1',
    creadaEn: '2026-12-17T09:00:00-03:00', respuesta: null, respondidaEn: null, actorRespuestaId: null,
    ...cambios,
  };
}

export function cupoDePrueba(cambios: Partial<Cupo> = {}): Cupo {
  return {
    id: 'CUPO-1', citaOrigenId: 'CIT-1', inicio: '2026-12-17T10:00:00-03:00', fin: '2026-12-17T10:30:00-03:00',
    centroId: 'CEN-01', especialidad: { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' },
    profesionalId: 'PROF-01', boxId: 'B1', estadoGestion: 'libre', liberadoEn: '2026-12-17T08:55:00-03:00',
    ofertaPendiente: null, citaRecuperadaId: null,
    ...cambios,
  };
}

export function candidatosDePrueba(): Candidatos {
  const base = { prioridad: 'Alta', centroId: 'CEN-01' } as const;
  return {
    recomendado: { ...base, pacienteId: 'PAC-022', fechaIngreso: '2026-11-28', motivo: 'Motivo del servidor.' },
    siguientes: [{ ...base, pacienteId: 'PAC-014', fechaIngreso: '2026-12-01', motivo: 'Segundo motivo.' }],
    excluidos: [{ pacienteId: 'PAC-070', codigoExclusion: 'CENTRO_DISTINTO', detalle: 'Corresponde a otro centro.' }],
  };
}
