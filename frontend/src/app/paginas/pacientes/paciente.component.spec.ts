import { TestBed } from '@angular/core/testing';
import type { Asistencias, PacienteResumen } from '../../api/modelos';
import { AuthService } from '../../core/auth.service';
import { SESION_SECRETARIA } from '../../core/auth.service.spec';
import { montarPagina, problema } from '../pagina.prueba';
import { PacienteComponent } from './paciente.component';

export const RESUMEN: PacienteResumen = {
  pacienteId: 'PAC-191', nombres: 'Camila', apellidoPaterno: 'Araya', apellidoMaterno: 'Bustos',
  nombreCompleto: 'Camila Araya Bustos', edad: 45, fechaNacimiento: '1981-04-09', identificadorFicha: 'PAC-191',
  tipoIdentificadorCodigo: '1', contacto: { telefono: '+56 9 0000 1191', correo: null, preferencia: null },
  comuna: 'Providencia', prevision: null, datosFicticios: true,
};

describe('PacienteComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<PacienteComponent>>>;
  const abrir = async (rol: 'secretaria' | 'medico' = 'secretaria') => {
    p = await montarPagina(PacienteComponent);
    TestBed.inject(AuthService).adoptar({ ...SESION_SECRETARIA, rol });
    p.fixture.componentRef.setInput('id', 'PAC-191');
    await p.asentar();
  };
  const responder = async (resumen: PacienteResumen = RESUMEN, asistencias: Asistencias['asistencias'] = []) => {
    p.servidor.expectOne('/api/pacientes/PAC-191/resumen').flush(resumen);
    p.servidor.expectOne('/api/pacientes/PAC-191/asistencias').flush({ pacienteId: 'PAC-191', asistencias });
    await p.asentar();
  };
  const dato = (etiqueta: string) =>
    Array.from(p.raiz.querySelectorAll('dl > div')).find((d) => d.querySelector('dt')?.textContent?.trim() === etiqueta)
      ?.querySelector('dd')?.textContent?.trim();

  it('identifica al paciente con datos personales y administrativos, y dice lo que falta', async () => {
    await abrir();
    await responder();
    expect(p.raiz.querySelector('h1')?.textContent).toContain('Camila Araya Bustos');
    expect(p.raiz.querySelector('[data-testid=datos-ficticios]')?.textContent).toContain('ficticios');
    expect(dato('Código de paciente')).toBe('PAC-191');
    expect(dato('Edad')).toBe('45 años');
    expect(dato('Fecha de nacimiento')).toBe('09-04-1981');
    expect(dato('Teléfono')).toBe('+56 9 0000 1191');
    expect(dato('Correo')).toBe('No disponible');
    expect(dato('Previsión')).toBe('No disponible');
    expect(dato('Comuna')).toBe('Providencia');
  });

  it('muestra el historial de asistencias original, sin atribuirle médico ni diagnóstico', async () => {
    await abrir();
    await responder(RESUMEN, [
      { fecha: '2026-10-05', estado: 'no_asistio', fuente: 'original' },
      { fecha: '2026-09-17', estado: 'asistio', fuente: 'original' },
    ]);
    const historial = p.raiz.querySelector('[data-testid=historial-original]')!;
    expect(historial.textContent).toContain('Historial original del desafío');
    const filas = Array.from(historial.querySelectorAll('tbody tr'))
      .map((f) => Array.from(f.querySelectorAll('td')).map((c) => c.textContent!.trim()).join(' '));
    expect(filas).toEqual(['05-10-2026 No asistió', '17-09-2026 Asistió']);
  });

  it('sin registros en el historial original lo dice sin suponer nada', async () => {
    await abrir();
    await responder();
    expect(p.raiz.querySelector('[data-testid=historial-original]')?.textContent)
      .toContain('El historial original no tiene registros de este paciente.');
  });

  it('secretaría no ve acceso a la ficha clínica', async () => {
    await abrir('secretaria');
    await responder();
    expect(p.raiz.querySelector('a[data-testid=abrir-ficha]')).toBeNull();
  });

  it('el médico ve el acceso a la ficha clínica demostrativa', async () => {
    await abrir('medico');
    await responder();
    expect(p.raiz.querySelector('a[data-testid=abrir-ficha]')?.getAttribute('href')).toBe('/pacientes/PAC-191/ficha');
  });

  it('si el servidor niega el acceso lo explica y no muestra datos', async () => {
    await abrir();
    p.servidor.expectOne('/api/pacientes/PAC-191/resumen').flush(...problema('Paciente fuera del ámbito de atención autorizado.', 403));
    p.servidor.expectOne('/api/pacientes/PAC-191/asistencias').flush(...problema('Paciente fuera del ámbito.', 403));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('Paciente fuera del ámbito de atención autorizado.');
    expect(p.raiz.querySelector('dl')).toBeNull();
  });
});
