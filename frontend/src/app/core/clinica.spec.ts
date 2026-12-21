import { describirActor, describirOrigen, NO_DISPONIBLE } from './clinica';

/** BE-20: autoría con el mismo formato en toda la app; datos ficticios. */
describe('describirActor (BE-20)', () => {
  it('muestra nombre y rol cuando el servidor los resuelve', () => {
    expect(describirActor({ usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas', rol: 'secretaria' }))
      .toBe('Daniela Montes Rojas (Secretaría)');
    expect(describirActor({ usuarioId: 'USR-MED-01', nombreCompleto: 'Andrea Solís Becerra', rol: 'medico' }))
      .toBe('Andrea Solís Becerra (Médico)');
  });

  it('sin nombre usa el ID técnico, y sin nada dice «No disponible» (no adivina)', () => {
    expect(describirActor({ usuarioId: 'SEC-DEMO-02', nombreCompleto: null, rol: null })).toBe('SEC-DEMO-02');
    expect(describirActor(null, 'SEC-DEMO-03')).toBe('SEC-DEMO-03');
    expect(describirActor(undefined)).toBe(NO_DISPONIBLE);
  });

  it('nombre sin rol se muestra solo', () => {
    expect(describirActor({ usuarioId: 'X', nombreCompleto: 'Persona Ficticia' })).toBe('Persona Ficticia');
  });
});

describe('describirOrigen (BE-19 y BE-20)', () => {
  it('las citas de demostración se rotulan «Demo simulada», sin autor ni fecha inventados', () => {
    expect(describirOrigen({ tipo: 'simulada', creadaEn: null, creadaPor: null }, 'America/Santiago')).toEqual({
      origen: 'Demo simulada', creadaEn: NO_DISPONIBLE, creadaPor: NO_DISPONIBLE,
    });
  });

  it('una cita recuperada muestra quién la creó con su rol', () => {
    const o = describirOrigen({
      tipo: 'recuperada', creadaEn: '2026-12-17T09:00:00-03:00',
      creadaPor: { usuarioId: 'SEC-DEMO-01', nombreCompleto: 'Daniela Montes Rojas', rol: 'secretaria' },
    }, 'America/Santiago');
    expect(o.creadaPor).toBe('Daniela Montes Rojas (Secretaría)');
    expect(o.creadaEn).toBe('17-12-2026 09:00');
  });
});
