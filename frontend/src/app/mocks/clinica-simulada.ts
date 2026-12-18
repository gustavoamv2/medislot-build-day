import type { FichaClinicaDemo, PacienteIdentidad, PacienteResumen, ProfesionalIdentidad } from '../api/modelos';

/*
 * Datos clínicos SINTÉTICOS para los mocks de desarrollo (FE-07). No vienen de data/ ni de ninguna persona:
 * se derivan del número del código del paciente para que sean estables entre recargas.
 * El servidor clínico de Codex tiene los suyos; estos solo permiten usar las pantallas sin servidor.
 */
const NOMBRES = ['Camila', 'Matías', 'Valentina', 'Benjamín', 'Isidora', 'Tomás', 'Antonia', 'Joaquín',
  'Florencia', 'Vicente', 'Javiera', 'Martín'];
const APELLIDOS = ['Araya', 'Bustos', 'Cáceres', 'Donoso', 'Espinoza', 'Fuentes', 'Gallardo', 'Henríquez',
  'Ibarra', 'Jara', 'Lagos', 'Muñoz', 'Navarro', 'Orellana', 'Pizarro', 'Quiroz', 'Riquelme', 'Sepúlveda',
  'Tapia', 'Vergara'];
const MEDICOS: Record<string, string> = {
  'PROF-01': 'Andrea Solís Becerra', 'PROF-02': 'Rodrigo Valdés Mena', 'PROF-03': 'Paula Contreras Olave',
  'PROF-04': 'Felipe Ortúzar Lillo', 'PROF-05': 'Carolina Peña Saavedra', 'PROF-06': 'Diego Barrios Toro',
  'PROF-07': 'Macarena Silva Ruiz', 'PROF-08': 'Ignacio Rojas Cifuentes',
};
const HOY = { anio: 2026, mes: 12, dia: 16 };

const numero = (id: string) => Number(id.replace(/\D/g, '')) || 0;
const dos = (n: number) => String(n).padStart(2, '0');

function nacimiento(id: string): { fecha: string; edad: number } {
  const n = numero(id);
  const anio = HOY.anio - (18 + ((n * 13) % 70));
  const mes = (n % 12) + 1;
  const dia = (n % 27) + 1;
  const cumplio = mes < HOY.mes || (mes === HOY.mes && dia <= HOY.dia);
  return { fecha: `${anio}-${dos(mes)}-${dos(dia)}`, edad: HOY.anio - anio - (cumplio ? 0 : 1) };
}

export function identidad(id: string): PacienteIdentidad {
  const n = numero(id);
  const nombres = NOMBRES[n % NOMBRES.length];
  const apellidoPaterno = APELLIDOS[n % APELLIDOS.length];
  const apellidoMaterno = APELLIDOS[(n * 7 + 3) % APELLIDOS.length];
  return {
    pacienteId: id, nombres, apellidoPaterno, apellidoMaterno,
    nombreCompleto: `${nombres} ${apellidoPaterno} ${apellidoMaterno}`, edad: nacimiento(id).edad,
  };
}

export function profesional(id: string): ProfesionalIdentidad {
  return { profesionalId: id, nombreCompleto: MEDICOS[id] ?? null };
}

export function resumen(id: string, tipoIdentificadorCodigo: string | null): PacienteResumen {
  const n = numero(id);
  return {
    ...identidad(id),
    fechaNacimiento: nacimiento(id).fecha,
    identificadorFicha: id,
    tipoIdentificadorCodigo,
    // Contactos de prueba no contactables (dominio y numeración reservados para ejemplos).
    contacto: n % 5 === 0 ? null : { telefono: `+56 9 0000 ${String(1000 + n).slice(-4)}`, correo: `paciente${n}@example.invalid`, preferencia: null },
    comuna: ['Providencia', 'Ñuñoa', 'Santiago', 'Las Condes', 'La Reina'][n % 5],
    prevision: n % 3 === 0 ? 'Isapre (ficticia)' : 'Fonasa (ficticio)',
    datosFicticios: true,
  };
}

/** Solo los códigos impares tienen ejemplo clínico: los demás muestran listas vacías, como en el servidor. */
export function ficha(id: string): FichaClinicaDemo {
  const n = numero(id);
  const vacia: FichaClinicaDemo = {
    paciente: identidad(id), datosFicticios: true, resumen: null,
    antecedentes: [], alergias: [], medicamentosRegistrados: [], atenciones: [], resultados: [],
  };
  if (n % 2 === 0) return vacia;
  const atenciones: FichaClinicaDemo['atenciones'] = [
    {
      id: `ATN-${n}-2`, fecha: '2026-11-04', profesionalNombre: MEDICOS['PROF-01'], especialidad: 'Cardiología',
      resumen: 'Control de presión arterial. Cifras en rango con el tratamiento actual (ejemplo ficticio).', fuente: 'simulada',
    },
    {
      id: `ATN-${n}-1`, fecha: '2026-08-19', profesionalNombre: MEDICOS['PROF-02'], especialidad: 'Cardiología',
      resumen: 'Evaluación por palpitaciones ocasionales. Se solicita perfil lipídico (ejemplo ficticio).', fuente: 'simulada',
    },
  ];
  return {
    ...vacia,
    resumen: atenciones[0].resumen,
    antecedentes: [{ descripcion: 'Hipertensión arterial en control (ficticio)', fecha: '2023-05-10', fuente: 'simulada' }],
    alergias: n % 3 === 0 ? [{ descripcion: 'Penicilina (ficticio)', fecha: '2019-02-01', fuente: 'simulada' }] : [],
    medicamentosRegistrados: [{ descripcion: 'Losartán 50 mg cada 12 horas (ficticio)', fecha: '2026-08-19', fuente: 'simulada' }],
    atenciones,
    resultados: [
      { nombre: 'Colesterol LDL', valor: '118', unidad: 'mg/dL', fecha: '2026-08-26', fuente: 'simulada' },
      { nombre: 'Hemoglobina glicosilada', valor: '5,8', unidad: '%', fecha: '2026-08-26', fuente: 'simulada' },
    ],
  };
}
