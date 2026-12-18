// Genera los fixtures de los mocks de desarrollo a partir de data/ (solo lectura).
// Uso: npm run gen:fixtures
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = new URL('../../data/', import.meta.url);
const salida = fileURLToPath(new URL('../src/app/mocks/fixtures.json', import.meta.url));

// Referencia fija del paquete de datos (D6).
const AHORA = '2026-12-16T12:00:00-03:00';
const HOY = '2026-12-16';
const DIAS_RIESGO = 90;

function leerCsv(nombre, separador = ',') {
  const [cabecera, ...filas] = readFileSync(new URL(nombre, raiz), 'utf8')
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map((l) => l.split(separador));
  // Ningún CSV del paquete usa comillas; si eso cambia, hay que fallar y no adivinar.
  for (const fila of filas) {
    if (fila.length !== cabecera.length || fila.some((c) => c.includes('"'))) {
      throw new Error(`${nombre}: fila no soportada: ${fila.join(separador)}`);
    }
  }
  return filas.map((f) => Object.fromEntries(cabecera.map((c, i) => [c, f[i]])));
}

const catalogo = (archivo) =>
  leerCsv(`codigos_n231/${archivo}`, ';').map((f) => {
    const [codigo, valor] = Object.values(f);
    return { codigo, valor };
  });

const sumarDias = (fecha, dias) => {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

const sumarMinutos = (fechaHora, minutos) =>
  new Date(Date.parse(`${fechaHora.replace(' ', 'T')}:00Z`) + minutos * 60_000)
    .toISOString()
    .slice(0, 19);

const agenda = leerCsv('agenda.csv');
const valorEspecialidad = new Map(
  catalogo('especialidad-subespecialidad_medica_v1.0.0.csv').map((e) => [e.codigo, e.valor]),
);

const especialidades = new Map();
const profesionales = new Map();
const boxes = new Map();
for (const c of agenda) {
  const codigo = c.especialidad_codigo;
  const valor = valorEspecialidad.get(codigo);
  if (!valor) throw new Error(`Especialidad ${codigo} sin código N231`);
  especialidades.set(codigo, { codigo, valor, alias: c.especialidad });
  // LEEME.txt: toda la agenda pertenece a CEN-01.
  profesionales.set(c.profesional_id, {
    id: c.profesional_id,
    centroId: 'CEN-01',
    especialidadCodigo: codigo,
  });
  boxes.set(c.box, { id: c.box, centroId: 'CEN-01' });
}

const desde = sumarDias(HOY, -DIAS_RIESGO);
const ausencias = new Map();
const historialOriginal = leerCsv('historial_asistencia.csv');
// FE-07: historial de asistencia tal como lo entrega el desafío (fuente original, sin profesional ni diagnóstico).
const historial = historialOriginal.map((h) => ({ pacienteId: h.paciente_id, fecha: h.fecha, estado: h.estado_final }));
for (const h of historialOriginal) {
  if (h.estado_final === 'no_asistio' && h.fecha >= desde && h.fecha <= HOY) {
    ausencias.set(h.paciente_id, [...(ausencias.get(h.paciente_id) ?? []), h.fecha].sort());
  }
}

// El API también cuenta las ausencias ya registradas en la agenda.
for (const c of agenda) {
  const fecha = c.fecha_hora.slice(0, 10);
  if (c.estado === 'no_asistio' && fecha <= HOY) {
    ausencias.set(c.paciente_id, [...(ausencias.get(c.paciente_id) ?? []), fecha].sort());
  }
}

const ACCIONES = {
  agendada: ['confirmada', 'cancelada', 'no_asistio'],
  confirmada: ['llego', 'cancelada', 'no_asistio'],
  llego: ['atendida'],
  atendida: [],
  cancelada: [],
  no_asistio: [],
};

const citas = agenda.map((c) => {
  const fechas = ausencias.get(c.paciente_id) ?? [];
  return {
    id: c.cita_id,
    inicio: `${sumarMinutos(c.fecha_hora, 0)}-03:00`,
    fin: `${sumarMinutos(c.fecha_hora, Number(c.duracion_min))}-03:00`,
    pacienteId: c.paciente_id,
    profesionalId: c.profesional_id,
    boxId: c.box,
    centroId: 'CEN-01',
    especialidad: especialidades.get(c.especialidad_codigo),
    tipoConsultaCodigo: c.tipo_consulta_codigo,
    tipoIdentificador: c.tipo_identificador,
    estado: c.estado,
    riesgoInasistencia: { riesgo: fechas.length >= 2, conteo: fechas.length, fechas },
    accionesPermitidas: ACCIONES[c.estado],
    version: 1,
    cupoId: null,
  };
});

// Orden de la fuente: el frontend no ordena ni prioriza la lista de espera.
const listaEspera = leerCsv('lista_espera.csv').map((p) => {
  const valor = valorEspecialidad.get(p.especialidad_codigo);
  if (!valor) throw new Error(`Especialidad ${p.especialidad_codigo} sin código N231`);
  return {
    pacienteId: p.paciente_id,
    prioridad: p.prioridad,
    fechaIngreso: p.fecha_ingreso,
    centroId: p.centro_id,
    especialidad: { codigo: p.especialidad_codigo, valor, alias: p.especialidad },
  };
});

const porId = (a, b) => a.id.localeCompare(b.id);
const fixtures = {
  reloj: { ahora: AHORA, zona: 'America/Santiago', modoDemo: true },
  usuarios: [
    { id: 'USR-SEC-01', nombre: 'Secretaria demo', rol: 'secretaria', centroId: 'CEN-01' },
    { id: 'USR-JEF-01', nombre: 'Jefatura demo', rol: 'jefa', centroId: 'CEN-01' },
  ],
  catalogos: {
    centros: leerCsv('centros.csv').map((c) => ({
      id: c.centro_id,
      nombre: c.nombre,
      codigoDeis: c.codigo_deis,
      regionCodigo: c.region_codigo,
      comunaCodigo: c.comuna_codigo,
    })),
    profesionales: [...profesionales.values()].sort(porId),
    boxes: [...boxes.values()].sort(porId),
    especialidades: [...especialidades.values()].sort((a, b) => a.valor.localeCompare(b.valor, 'es')),
    estados: Object.keys(ACCIONES),
    tiposConsulta: catalogo('consulta_clinica_v1.0.0.csv'),
    tiposIdentificador: catalogo('tipo_identificador_v1.0.0.csv'),
  },
  citas,
  listaEspera,
  historial,
};

writeFileSync(salida, JSON.stringify(fixtures, null, 1) + '\n');
console.log(`fixtures.json: ${citas.length} citas, ${especialidades.size} especialidades`);
