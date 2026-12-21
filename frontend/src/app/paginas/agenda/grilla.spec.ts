import { citaDePrueba } from './cita.prueba';
import { armarGrilla } from './grilla';

const zona = 'America/Santiago';
const a = (hora: string) => `2026-12-17T${hora}:00-03:00`;

describe('armarGrilla', () => {
  it('ordena horas y profesionales, y deja vacías las celdas sin cita', () => {
    const g = armarGrilla([
      citaDePrueba({ id: 'C2', profesionalId: 'PROF-02', boxId: 'B2', inicio: a('09:30') }),
      citaDePrueba({ id: 'C1', inicio: a('09:00') }),
    ], zona);
    expect(g.horas).toEqual(['09:00', '09:30']);
    expect(g.columnas.map((c) => [c.profesionalId, c.boxes])).toEqual([['PROF-01', 'B1'], ['PROF-02', 'B2']]);
    expect(g.columnas.map((c) => c.celdas.map((celda) => celda.map((x) => x.id)))).toEqual([
      [['C1'], []], [[], ['C2']],
    ]);
  });

  it('conserva en la misma celda la cita cancelada y su reemplazo', () => {
    const g = armarGrilla([
      citaDePrueba({ id: 'C1', estado: 'cancelada' }), citaDePrueba({ id: 'C9', estado: 'agendada' }),
    ], zona);
    expect(g.columnas[0].celdas[0].map((c) => c.id)).toEqual(['C1', 'C9']);
  });

  it('muestra el alias solo si difiere del nombre oficial', () => {
    const alias = (valor: string, al: string) =>
      armarGrilla([citaDePrueba({ especialidad: { codigo: '1', valor, alias: al } })], zona).columnas[0].alias;
    expect(alias('Psiquiatría Adulto', 'Salud mental')).toBe('Salud mental');
    expect(alias('Medicina Interna', 'Medicina interna')).toBeNull();
  });

  it('nombra a cada profesional con el dato de la cita o, si falta, con el catálogo (FE-14)', () => {
    const g = armarGrilla([
      citaDePrueba({ id: 'C1', profesionalId: 'PROF-01', profesional: { profesionalId: 'PROF-01', nombreCompleto: 'Andrea Solís Becerra' } }),
      citaDePrueba({ id: 'C2', profesionalId: 'PROF-02', boxId: 'B2' }),
      citaDePrueba({ id: 'C3', profesionalId: 'PROF-03', boxId: 'B3' }),
    ], zona, [
      { id: 'PROF-02', centroId: 'CEN-01', especialidadCodigo: '48', nombreCompleto: 'Tomás Araya Campos' },
      { id: 'PROF-03', centroId: 'CEN-01', especialidadCodigo: '48' },
    ]);
    expect(g.columnas.map((c) => c.nombre)).toEqual(['Andrea Solís Becerra', 'Tomás Araya Campos', null]);
  });
});
