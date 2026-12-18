import type { components, operations } from './esquema';

type Esquemas = components['schemas'];

export type Agenda = Omit<Esquemas['Agenda'], 'citas'> & { citas: Cita[] };
export type Candidatos = Esquemas['Candidatos'];
export type Catalogos = Esquemas['Catalogos'];
export type Centro = Esquemas['Centro'];
/** En modo clínico el servidor agrega identidad, médico tratante y origen (FE-07). En v1.0.1 no vienen. */
export type Cita = Esquemas['Cita'] & ExtensionCitaClinica;
export type Cupo = Esquemas['Cupo'];
export type Especialidad = Esquemas['Especialidad'];
export type EstadoCita = Esquemas['EstadoCita'];
export type EstadoCupo = Esquemas['EstadoCupo'];
export type Escenario = Esquemas['Escenario'];
export type EscenarioResult = Esquemas['EscenarioResult'];
export type Oferta = Esquemas['Oferta'];
export type ProblemDetails = Esquemas['ProblemDetails'];
export type Recordatorio = Esquemas['Recordatorio'];
export type Reloj = Esquemas['Reloj'];
export type Reportes = Esquemas['Reportes'];
export type RespuestaOferta = Esquemas['RespuestaOferta'];
export type RespuestaOfertaResult = Esquemas['RespuestaOfertaResult'];
export type ResultadoRecordatorio = Esquemas['RecordatorioRequest']['resultado'];
export type TransicionRequest = Esquemas['TransicionRequest'];
export type TransicionResponse = Esquemas['TransicionResponse'];
export type Usuario = Esquemas['Usuario'];

export type FiltrosAgenda = operations['obtenerAgenda']['parameters']['query'];

/**
 * Lista de espera de un centro. PROPUESTA del frontend: no está en el contrato v1.0.1
 * ni en el handoff v1.1. Hasta que Codex la publique solo existe en los mocks de desarrollo.
 */
export interface PacienteEnEspera {
  pacienteId: string;
  prioridad: 'Alta' | 'Media' | 'Baja';
  fechaIngreso: string;
  centroId: string;
  especialidad: Especialidad;
}
export interface ListaEspera {
  centroId: string;
  pacientes: PacienteEnEspera[];
}

/**
 * Sesión autenticada (handoff Clinical v1.1, §4 "Sesión"). PROPUESTA aún sin contrato publicado:
 * POST /api/auth/login, GET /api/auth/me y POST /api/auth/logout con cookie httpOnly del servidor.
 */
export type Rol = 'secretaria' | 'medico' | 'jefatura';
export interface CentroSesion {
  id: string;
  nombre: string;
}
export interface SesionUsuario {
  usuarioId: string;
  nombreCompleto: string;
  rol: Rol;
  centros: CentroSesion[];
  profesionalId: string | null;
  permisos: string[];
}
export interface Credenciales {
  usuario: string;
  contrasena: string;
}

/*
 * Gestión clínica (FE-07). PROPUESTA aún sin contrato publicado: sigue HANDOFF-CLINICAL.md de Codex
 * (BE-06 a BE-09). Todo dato personal o clínico es ficticio (`datosFicticios: true`).
 * `fuente: 'original'` = historial entregado por el desafío; `fuente: 'simulada'` = información clínica sintética.
 */
export interface PacienteIdentidad {
  pacienteId: string;
  nombres: string | null;
  apellidoPaterno: string | null;
  apellidoMaterno: string | null;
  nombreCompleto: string | null;
  edad: number | null;
}
export interface ProfesionalIdentidad {
  profesionalId: string;
  nombreCompleto: string | null;
}
export interface OrigenCita {
  tipo: 'importada' | 'recuperada';
  creadaEn: string | null;
  creadaPor: { usuarioId: string; nombreCompleto: string } | null;
}
export interface ExtensionCitaClinica {
  paciente?: PacienteIdentidad | null;
  profesional?: ProfesionalIdentidad | null;
  origen?: OrigenCita | null;
}
export interface PacienteResumen extends PacienteIdentidad {
  fechaNacimiento: string | null;
  identificadorFicha: string;
  tipoIdentificadorCodigo: string | null;
  contacto: { telefono: string | null; correo: string | null; preferencia: string | null } | null;
  comuna: string | null;
  prevision: string | null;
  datosFicticios: true;
}
export interface Asistencia {
  fecha: string;
  /** Valor del historial original: asistio, no_asistio o cancelada. */
  estado: string;
  fuente: 'original';
}
export interface Asistencias {
  pacienteId: string;
  asistencias: Asistencia[];
}
export interface RegistroSimulado {
  descripcion: string;
  fecha: string | null;
  fuente: 'simulada';
}
export interface AtencionSimulada {
  id: string;
  fecha: string;
  profesionalNombre: string | null;
  especialidad: string | null;
  resumen: string | null;
  fuente: 'simulada';
}
export interface ResultadoExamen {
  nombre: string;
  valor: string | null;
  unidad: string | null;
  fecha: string | null;
  fuente: 'simulada';
}
export interface FichaClinicaDemo {
  paciente: PacienteIdentidad;
  datosFicticios: true;
  resumen: string | null;
  antecedentes: RegistroSimulado[];
  alergias: RegistroSimulado[];
  medicamentosRegistrados: RegistroSimulado[];
  atenciones: AtencionSimulada[];
  resultados: ResultadoExamen[];
}
