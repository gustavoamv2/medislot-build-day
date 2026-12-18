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

/*
 * Registro de atención (FE-09). PROPUESTA posterior a v1.1.0, tomada de HANDOFF-CLINICAL.md (BE-11):
 * aún no está en contracts/openapi.yaml. Al versionarse el contrato se reemplaza por los tipos generados.
 * Toda nota es ficticia (`datosFicticios: true`, `fuente: 'simulada'`).
 */
export interface AtencionRegistrada {
  citaId: string;
  profesionalId: string;
  profesionalNombre: string;
  actorId: string;
  registradaEn: string;
  motivo: string;
  hallazgos: string;
  resultado: string;
  observaciones: string | null;
  datosFicticios: true;
  fuente: 'simulada';
}
export interface EstadoAtencion {
  citaId: string;
  pacienteId: string;
  estado: EstadoCita;
  version: number;
  /** Solo true para una cita en `llego` que aún no tiene nota. */
  puedeRegistrar: boolean;
  atencion: AtencionRegistrada | null;
}
export interface RegistroAtencion {
  version: number;
  motivo: string;
  hallazgos: string;
  resultado: string;
  observaciones: string | null;
}
/** Límites de BE-11 (caracteres). */
export const LIMITES_ATENCION = { motivo: 1000, hallazgos: 4000, resultado: 2000, observaciones: 2000 } as const;
/** La ficha agrega las visitas cerradas en MediSlot, separadas de las atenciones históricas simuladas. */
export type FichaConVisitas = FichaClinicaDemo & { visitasRegistradas?: AtencionRegistrada[] };
