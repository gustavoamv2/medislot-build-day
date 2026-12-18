import type { Cita } from '../../api/modelos';

/** Cita base para pruebas unitarias. */
export function citaDePrueba(cambios: Partial<Cita> = {}): Cita {
  return {
    id: 'CIT-1', inicio: '2026-12-17T10:00:00-03:00', fin: '2026-12-17T10:30:00-03:00',
    pacienteId: 'PAC-001', profesionalId: 'PROF-01', boxId: 'B1', centroId: 'CEN-01',
    especialidad: { codigo: '48', valor: 'Psiquiatría Adulto', alias: 'Salud mental' },
    tipoConsultaCodigo: '1', tipoIdentificador: '7', estado: 'confirmada',
    riesgoInasistencia: { riesgo: false, conteo: 0, fechas: [] },
    accionesPermitidas: ['llego', 'cancelada', 'no_asistio'], version: 4, cupoId: null,
    ...cambios,
  };
}
