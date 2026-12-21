import type { components, operations } from './esquema';

type Esquemas = components['schemas'];

export type Agenda = Esquemas['Agenda'];
export type Candidatos = Esquemas['Candidatos'];
export type Catalogos = Esquemas['Catalogos'];
export type Centro = Esquemas['Centro'];
/** En modo clínico trae paciente, profesional y origen; el legado no los envía. */
export type Cita = Esquemas['Cita'];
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

/*
 * Contrato v1.1 (Clinical Demo). Modo clínico en el puerto 5088; el legado (5083) no envía
 * identidad, sesión ni endpoints de paciente. Todo dato personal o clínico es ficticio.
 * `fuente: 'original'` = historial del desafío; `fuente: 'simulada'` = información clínica sintética.
 */
export type PacienteEnEspera = Esquemas['PacienteEnEspera'];
export type ListaEspera = Esquemas['ListaEspera'];

export type Rol = Esquemas['RolClinico'];
export type CentroSesion = Esquemas['CentroSesion'];
export type SesionUsuario = Esquemas['SesionUsuario'];
export type Credenciales = Esquemas['LoginRequest'];

export type PacienteIdentidad = Esquemas['PacienteIdentidad'];
export type ProfesionalIdentidad = Esquemas['ProfesionalIdentidad'];
export type OrigenCita = Esquemas['OrigenCita'];
export type PacienteResumen = Esquemas['PacienteResumen'];
export type Asistencia = Esquemas['AsistenciaOriginal'];
export type Asistencias = Esquemas['HistorialAsistencia'];
export type RegistroSimulado = Esquemas['ObservacionClinica'];
export type AtencionSimulada = Esquemas['AtencionClinica'];
export type ResultadoExamen = Esquemas['ResultadoClinico'];
export type FichaClinicaDemo = Esquemas['FichaClinicaDemo'];

// Registro de atención (FE-09 / BE-11, contrato v1.2.0). Toda nota es ficticia.
export type AtencionRegistrada = Esquemas['AtencionRegistrada'];
export type EstadoAtencion = Esquemas['EstadoAtencion'];
export type RegistroAtencion = Esquemas['RegistroAtencion'];
/** Límites de RegistroAtencion en el contrato v1.2.0 (caracteres), para contadores y maxlength. */
export const LIMITES_ATENCION = { motivo: 1000, hallazgos: 4000, resultado: 2000, observaciones: 2000 } as const;

/*
 * Búsqueda de pacientes (FE-11). PROPUESTA enviada a Codex, aún fuera del contrato v1.2.0:
 * GET /api/pacientes/busqueda?q=&pagina=&tamano=. El servidor decide qué citas ve cada perfil.
 */
export interface ResultadoBusqueda {
  citaId: string;
  pacienteId: string;
  nombreCompleto: string | null;
  inicio: string;
  profesional: { id: string; nombreCompleto: string | null };
  especialidad: Especialidad;
  centro: { id: string; nombre: string };
  estado: EstadoCita;
}
export interface BusquedaPacientes {
  q: string;
  pagina: number;
  tamano: number;
  total: number;
  resultados: ResultadoBusqueda[];
}
