import type { FichaClinicaDemo } from '../../api/modelos';
import { montarPagina, problema } from '../pagina.prueba';
import { FichaComponent } from './ficha.component';

const FICHA: FichaClinicaDemo = {
  paciente: {
    pacienteId: 'PAC-191', nombres: 'Camila', apellidoPaterno: 'Araya', apellidoMaterno: 'Bustos',
    nombreCompleto: 'Camila Araya Bustos', edad: 45,
  },
  datosFicticios: true,
  resumen: 'Control de presión arterial.',
  antecedentes: [{ descripcion: 'Hipertensión arterial', fecha: '2023-05-10', fuente: 'simulada' }],
  alergias: [],
  medicamentosRegistrados: [{ descripcion: 'Losartán 50 mg', fecha: null, fuente: 'simulada' }],
  atenciones: [{
    id: 'A1', fecha: '2026-11-04', profesionalNombre: 'Andrea Solís Becerra', especialidad: 'Cardiología',
    resumen: 'Control de presión arterial.', fuente: 'simulada',
  }],
  resultados: [{ nombre: 'Colesterol LDL', valor: '118', unidad: 'mg/dL', fecha: '2026-08-26', fuente: 'simulada' }],
};

describe('FichaComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<FichaComponent>>>;
  const abrir = async (ficha: FichaClinicaDemo = FICHA) => {
    p = await montarPagina(FichaComponent);
    p.fixture.componentRef.setInput('id', 'PAC-191');
    await p.asentar();
    p.servidor.expectOne('/api/pacientes/PAC-191/ficha').flush(ficha);
    await p.asentar();
  };
  const pestanas = () => Array.from(p.raiz.querySelectorAll<HTMLButtonElement>('[role=tab]'));
  const panel = () => p.raiz.querySelector<HTMLElement>('[role=tabpanel]')!;
  const elegir = async (texto: string) => {
    pestanas().find((t) => t.textContent?.trim() === texto)!.click();
    await p.asentar();
  };

  it('se declara demostrativa y separa la información en cuatro pestañas', async () => {
    await abrir();
    expect(p.raiz.querySelector('[data-testid=datos-ficticios]')?.textContent)
      .toContain('Ficha demostrativa: toda la información clínica es ficticia');
    expect(pestanas().map((t) => t.textContent?.trim())).toEqual([
      'Resumen', 'Atenciones clínicas (simuladas)', 'Asistencia (original)', 'Antecedentes y resultados',
    ]);
    expect(pestanas()[0].getAttribute('aria-selected')).toBe('true');
    expect(panel().textContent).toContain('Camila Araya Bustos');
    expect(panel().textContent).toContain('Control de presión arterial.');
  });

  it('marca cada atención como simulada, con su médico y especialidad', async () => {
    await abrir();
    await elegir('Atenciones clínicas (simuladas)');
    const texto = panel().textContent!.replace(/\s+/g, ' ');
    for (const t of ['04-11-2026', 'Andrea Solís Becerra', 'Cardiología', 'Simulada']) expect(texto).toContain(t);
  });

  it('la asistencia viene del historial original, aparte de lo simulado', async () => {
    await abrir();
    await elegir('Asistencia (original)');
    p.servidor.expectOne('/api/pacientes/PAC-191/asistencias')
      .flush({ pacienteId: 'PAC-191', asistencias: [{ fecha: '2026-10-05', estado: 'no_asistio', fuente: 'original' }] });
    await p.asentar();
    expect(panel().textContent).toContain('Historial original del desafío');
    expect(panel().textContent).toContain('No asistió');
  });

  it('una lista vacía dice que no hay registros simulados, no que el paciente no tenga alergias', async () => {
    await abrir();
    await elegir('Antecedentes y resultados');
    const texto = panel().textContent!.replace(/\s+/g, ' ');
    for (const t of ['Hipertensión arterial', 'Losartán 50 mg', 'Colesterol LDL', '118 mg/dL']) expect(texto).toContain(t);
    const alergias = Array.from(panel().querySelectorAll('section')).find((s) => s.querySelector('h2')?.textContent === 'Alergias');
    expect(alergias?.querySelector('p')?.textContent).toBe('Sin registros simulados en este ejemplo.');
    expect(texto).not.toMatch(/sin alergias/i);
  });

  it('abre directamente la pestaña pedida en la dirección (?pestana=antecedentes)', async () => {
    p = await montarPagina(FichaComponent);
    p.fixture.componentRef.setInput('id', 'PAC-191');
    p.fixture.componentRef.setInput('pestana', 'antecedentes');
    await p.asentar();
    p.servidor.expectOne('/api/pacientes/PAC-191/ficha').flush(FICHA);
    await p.asentar();
    expect(pestanas()[3].getAttribute('aria-selected')).toBe('true');
  });

  it('las atenciones registradas en MediSlot van aparte de las históricas simuladas', async () => {
    await abrir({
      ...FICHA,
      visitasRegistradas: [{
        citaId: 'CIT-0050', profesionalId: 'PROF-01', profesionalNombre: 'Andrea Solís Becerra', actorId: 'USR-MED-01',
        registradaEn: '2026-12-16T12:10:00-03:00', motivo: 'Control ficticio', hallazgos: 'Sin hallazgos (ejemplo)',
        resultado: 'Alta (ejemplo)', observaciones: null, datosFicticios: true, fuente: 'simulada',
        especialidad: { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' },
        actor: { usuarioId: 'USR-MED-01', nombreCompleto: 'Andrea Solís Becerra', rol: 'medico' },
      }],
    });
    await elegir('Atenciones clínicas (simuladas)');
    const registradas = p.raiz.querySelector('[data-testid=visitas-registradas]')!;
    expect(registradas.querySelector('h2')?.textContent).toContain('Registradas en MediSlot');
    expect(registradas.textContent).toContain('Control ficticio');
    expect(registradas.textContent).toContain('Registrada por: Andrea Solís Becerra (Médico)');
    expect(registradas.querySelector('a')?.getAttribute('href')).toBe('/mi-agenda/citas/CIT-0050/atencion?fecha=2026-12-16');
  });

  it('se recorre con las flechas del teclado', async () => {
    await abrir();
    pestanas()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await p.asentar();
    expect(pestanas()[1].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(pestanas()[1]);
  });

  it('si el servidor la niega, explica que está fuera de su ámbito y no muestra datos', async () => {
    p = await montarPagina(FichaComponent);
    p.fixture.componentRef.setInput('id', 'PAC-136');
    await p.asentar();
    p.servidor.expectOne('/api/pacientes/PAC-136/ficha').flush(...problema('Ficha clínica fuera de tu ámbito asistencial.', 403));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Ficha clínica fuera de tu ámbito asistencial.');
    expect(pestanas()).toEqual([]);
  });
});
