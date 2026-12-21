import { TestBed } from '@angular/core/testing';
import type { AtencionRegistrada, EstadoAtencion } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { SESION_SECRETARIA } from '../../core/auth.service.spec';
import { RESUMEN } from '../pacientes/paciente.component.spec';
import { citaDePrueba } from '../agenda/cita.prueba';
import { montarPagina, problema } from '../pagina.prueba';
import { AtencionComponent } from './atencion.component';

const ESTADO: EstadoAtencion = {
  citaId: 'CIT-0050', pacienteId: 'PAC-191', estado: 'llego', version: 2, puedeRegistrar: true, atencion: null,
};
/** La cita tal como la entrega la agenda del médico: especialidad y centro vienen del servidor. */
const CITA = citaDePrueba({
  id: 'CIT-0050', pacienteId: 'PAC-191', inicio: '2026-12-16T14:30:00-03:00', estado: 'llego',
  especialidad: { codigo: '3', valor: 'Cardiología', alias: 'Cardiología' },
  profesional: { profesionalId: 'PROF-01', nombreCompleto: 'Andrea Solís Becerra' },
});
const NOTA: AtencionRegistrada = {
  citaId: 'CIT-0050', profesionalId: 'PROF-01', profesionalNombre: 'Andrea Solís Becerra', actorId: 'USR-MED-01',
  registradaEn: '2026-12-16T12:10:00-03:00', motivo: 'Control ficticio de presión', hallazgos: 'Sin hallazgos (ejemplo)',
  resultado: 'Mantiene tratamiento (ejemplo)', observaciones: null, datosFicticios: true, fuente: 'simulada',
};

describe('AtencionComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<AtencionComponent>>>;
  const abrir = async (estado: EstadoAtencion = ESTADO) => {
    p = await montarPagina(AtencionComponent);
    TestBed.inject(AuthService).adoptar({
      ...SESION_SECRETARIA, usuarioId: 'USR-MED-01', nombreCompleto: 'Andrea Solís Becerra', rol: 'medico', profesionalId: 'PROF-01',
    });
    p.fixture.componentRef.setInput('id', 'CIT-0050');
    p.fixture.componentRef.setInput('fecha', '2026-12-16');
    await p.asentar();
    p.servidor.expectOne('/api/citas/CIT-0050/atencion').flush(estado);
    await p.asentar();
    p.servidor.match('/api/pacientes/PAC-191/resumen').forEach((r) => r.flush(RESUMEN));
    p.servidor.match((r) => r.url === '/api/medicos/me/agenda').forEach((r) => {
      expect(r.request.params.get('fecha')).toBe('2026-12-16');
      r.flush({ fecha: '2026-12-16', centroId: 'CEN-01', totales: {}, citas: [CITA] });
    });
    await p.asentar();
  };
  const campo = (etiqueta: string) =>
    Array.from(p.raiz.querySelectorAll<HTMLTextAreaElement>('textarea'))
      .find((t) => p.raiz.querySelector(`label[for="${t.id}"]`)?.textContent?.trim().startsWith(etiqueta))!;
  const escribir = async (etiqueta: string, texto: string) => {
    const t = campo(etiqueta);
    t.value = texto;
    t.dispatchEvent(new Event('input'));
    await p.asentar();
  };
  const completar = async () => {
    await escribir('Motivo de consulta', 'Control ficticio de presión');
    await escribir('Hallazgos', 'Sin hallazgos (ejemplo)');
    await escribir('Resultado de la visita', 'Mantiene tratamiento (ejemplo)');
  };

  it('identifica paciente y médico, y da acceso a la ficha y los antecedentes', async () => {
    await abrir();
    const id = p.raiz.querySelector('[data-testid=identificacion]')!.textContent!.replace(/\s+/g, ' ');
    for (const t of ['Camila Araya Bustos', '45 años', 'PAC-191', 'Andrea Solís Becerra', 'Cardiología']) expect(id).toContain(t);
    expect(p.raiz.querySelector('[data-testid=datos-ficticios]')?.textContent).toContain('ficticios');
    const enlaces = Array.from(p.raiz.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(enlaces).toContain('/pacientes/PAC-191/ficha');
    expect(enlaces).toContain('/pacientes/PAC-191/ficha?pestana=antecedentes');
    expect(campo('Observaciones adicionales')).toBeTruthy();
  });

  it('el encabezado muestra paciente, PAC, médico, especialidad, centro, fecha y estado, todo del servidor (FE-12)', async () => {
    await abrir();
    const fila = (rotulo: string) => Array.from(p.raiz.querySelectorAll('[data-testid=identificacion] dl > div'))
      .find((d) => d.querySelector('dt')?.textContent?.trim() === rotulo)?.querySelector('dd')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(fila('Paciente')).toContain('Camila Araya Bustos');
    expect(fila('Código PAC')).toBe('PAC-191');
    expect(fila('Médico tratante')).toBe('Andrea Solís Becerra');
    expect(fila('Especialidad')).toBe('Cardiología');
    expect(fila('Centro médico')).toBe('Centro ficticio');
    expect(fila('Fecha de atención')).toBe('16-12-2026 14:30');
    expect(fila('Estado de la cita')).toBe('Llegó');
  });

  it('sin la cita en la agenda del día, no inventa especialidad ni centro', async () => {
    p = await montarPagina(AtencionComponent);
    TestBed.inject(AuthService).adoptar({ ...SESION_SECRETARIA, rol: 'medico', profesionalId: 'PROF-01' });
    p.fixture.componentRef.setInput('id', 'CIT-0050');
    await p.asentar();
    p.servidor.expectOne('/api/citas/CIT-0050/atencion').flush(ESTADO);
    await p.asentar();
    p.servidor.match('/api/pacientes/PAC-191/resumen').forEach((r) => r.flush(RESUMEN));
    p.servidor.match((r) => r.url === '/api/medicos/me/agenda')
      .forEach((r) => r.flush({ fecha: '2026-12-17', centroId: 'CEN-01', totales: {}, citas: [] }));
    await p.asentar();
    const texto = p.raiz.querySelector('[data-testid=identificacion]')!.textContent!;
    expect(texto).not.toContain('Cardiología');
    expect(texto).toContain('No disponible');
  });

  it('con el API v1.3 la especialidad llega en la atención aunque la agenda del día no tenga la cita', async () => {
    p = await montarPagina(AtencionComponent);
    TestBed.inject(AuthService).adoptar({ ...SESION_SECRETARIA, rol: 'medico', profesionalId: 'PROF-01' });
    p.fixture.componentRef.setInput('id', 'CIT-0050');
    await p.asentar();
    p.servidor.expectOne('/api/citas/CIT-0050/atencion')
      .flush({ ...ESTADO, especialidad: { codigo: '9', valor: 'Dermatología', alias: 'Dermatología' } });
    await p.asentar();
    p.servidor.match('/api/pacientes/PAC-191/resumen').forEach((r) => r.flush(RESUMEN));
    p.servidor.match((r) => r.url === '/api/medicos/me/agenda')
      .forEach((r) => r.flush({ fecha: '2026-12-17', centroId: 'CEN-01', totales: {}, citas: [] }));
    await p.asentar();
    expect(p.raiz.querySelector('[data-testid=identificacion]')!.textContent).toContain('Dermatología');
  });

  it('no envía si faltan campos obligatorios y dice cuáles', async () => {
    await abrir();
    p.boton('Guardar y finalizar atención')!.click();
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Completa motivo de consulta, hallazgos y resultado de la visita.');
    expect(campo('Hallazgos').getAttribute('aria-invalid')).toBe('true');
    p.servidor.expectNone('/api/citas/CIT-0050/atencion');
  });

  it('pide confirmar, guarda con la versión y una clave, y muestra la nota en modo lectura', async () => {
    await abrir();
    await completar();
    p.boton('Guardar y finalizar atención')!.click();
    await p.asentar();
    await p.confirmar('Guardar y finalizar');
    const pedido = p.servidor.expectOne((r) => r.method === 'POST' && r.url === '/api/citas/CIT-0050/atencion');
    expect(pedido.request.body).toEqual({
      version: 2, motivo: 'Control ficticio de presión', hallazgos: 'Sin hallazgos (ejemplo)',
      resultado: 'Mantiene tratamiento (ejemplo)', observaciones: null,
    });
    expect(pedido.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    pedido.flush({ ...ESTADO, estado: 'atendida', version: 3, puedeRegistrar: false, atencion: NOTA });
    await p.asentar();
    expect(p.raiz.querySelector('[role=status]')?.textContent).toContain('Atención registrada. La cita quedó como atendida.');
    expect(p.raiz.querySelector('textarea')).toBeNull();
    const nota = p.raiz.querySelector('[data-testid=nota-atencion]')!.textContent!;
    for (const t of ['Control ficticio de presión', 'Sin hallazgos (ejemplo)', 'Mantiene tratamiento (ejemplo)', '16-12-2026 12:10']) {
      expect(nota).toContain(t);
    }
  });

  it('si la cita cambió (409) lo explica y vuelve a pedir su estado', async () => {
    await abrir();
    await completar();
    p.boton('Guardar y finalizar atención')!.click();
    await p.asentar();
    await p.confirmar('Guardar y finalizar');
    p.servidor.expectOne((r) => r.method === 'POST').flush(...problema('Esta cita ya no admite registrar la atención.', 409));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Esta cita ya no admite registrar la atención.');
    p.servidor.expectOne((r) => r.method === 'GET' && r.url === '/api/citas/CIT-0050/atencion');
  });

  it('si se pierde la conexión, reintentar usa la misma clave', async () => {
    await abrir();
    await completar();
    p.boton('Guardar y finalizar atención')!.click();
    await p.asentar();
    await p.confirmar('Guardar y finalizar');
    const primero = p.servidor.expectOne((r) => r.method === 'POST');
    primero.error(new ProgressEvent('error'), { status: 0 });
    await p.asentar();
    p.boton('Reintentar')!.click();
    await p.asentar();
    const segundo = p.servidor.expectOne((r) => r.method === 'POST');
    expect(segundo.request.headers.get('Idempotency-Key')).toBe(primero.request.headers.get('Idempotency-Key'));
  });

  it('una atención ya registrada se muestra solo en modo lectura', async () => {
    await abrir({ ...ESTADO, estado: 'atendida', version: 3, puedeRegistrar: false, atencion: NOTA });
    expect(p.raiz.querySelector('textarea')).toBeNull();
    expect(p.raiz.querySelector('[data-testid=nota-atencion]')?.textContent).toContain('Solo lectura');
  });

  it('muestra quién cerró la atención con nombre y rol del servidor (BE-20)', async () => {
    await abrir({ ...ESTADO, estado: 'atendida', version: 3, puedeRegistrar: false, atencion: {
      ...NOTA, actor: { usuarioId: 'USR-MED-01', nombreCompleto: 'Andrea Solís Becerra', rol: 'medico' },
    } });
    expect(p.raiz.querySelector('[data-testid=nota-atencion]')?.textContent?.replace(/\s+/g, ' '))
      .toContain('por Andrea Solís Becerra (Médico)');
  });

  it('una respuesta sin actor (anterior a BE-20) muestra el ID técnico, no el usuario actual', async () => {
    await abrir({ ...ESTADO, estado: 'atendida', version: 3, puedeRegistrar: false, atencion: NOTA });
    expect(p.raiz.querySelector('[data-testid=nota-atencion]')?.textContent).toContain('por USR-MED-01');
  });

  it('una cita que no está en Llegó no ofrece el formulario', async () => {
    await abrir({ ...ESTADO, estado: 'confirmada', version: 1, puedeRegistrar: false });
    expect(p.raiz.querySelector('textarea')).toBeNull();
    expect(p.raiz.textContent).toContain('La atención se registra cuando el paciente llegó.');
  });

  it('una cita atendida sin nota no inventa una', async () => {
    await abrir({ ...ESTADO, estado: 'atendida', version: 1, puedeRegistrar: false });
    expect(p.raiz.textContent).toContain('Esta cita se cerró sin una nota registrada en MediSlot.');
  });
});
