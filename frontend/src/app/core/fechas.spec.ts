import { duracion, fechaEnZona, fechaHora, fechaLarga, horaEnZona, sumarDias } from './fechas';

describe('fechas', () => {
  const zona = 'America/Santiago';

  it('obtiene la fecha del centro aunque en UTC ya sea el día siguiente', () => {
    expect(fechaEnZona('2026-12-17T01:30:00Z', zona)).toBe('2026-12-16');
  });

  it('muestra la hora del centro en formato de 24 horas', () => {
    expect(horaEnZona('2026-12-16T12:00:00-03:00', zona)).toBe('12:00');
    expect(horaEnZona('2026-12-16T00:05:00-03:00', zona)).toBe('00:05');
  });

  it('escribe la fecha larga sin correr el día', () => {
    expect(fechaLarga('2026-12-16')).toBe('miércoles 16 de diciembre de 2026');
  });

  it('escribe duraciones cortas', () => {
    expect(duracion(45)).toBe('45 min');
    expect(duracion(60)).toBe('1 h');
    expect(duracion(125)).toBe('2 h 5 min');
    expect(duracion(26 * 60)).toBe('1 d 2 h');
  });

  it('escribe día y hora del centro', () => {
    expect(fechaHora('2026-12-17T09:05:00-03:00', zona)).toBe('17-12-2026 09:05');
  });

  it('suma y resta días cruzando el fin de año', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2027-01-01', -1)).toBe('2026-12-31');
  });
});
