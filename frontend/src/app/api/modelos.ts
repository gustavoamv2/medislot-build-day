/*
 * Tipos de la propuesta v1.6.0 de Codex (BE-12 a BE-20; SHA-256 AA960658…). contracts/openapi.yaml sigue en v1.2
 * hasta que Gustavo promueva v1.6; entonces `npm run gen:api` regenera esquema.ts y este import vuelve a './esquema'.
 */
import type { components, operations } from './esquema-v16';

type Esquemas = components['schemas'];
type EsquemasPropuesta = Esquemas;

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
/** BE-20: identidad vigente de quien hizo algo; nombre y rol pueden ser null si no se resuelven. */
export type ActorIdentidad = Esquemas['ActorIdentidad'];
export type EventoEstadoCita = Esquemas['EventoEstadoCita'];
export type PacienteResumen = Esquemas['PacienteResumen'];
export type Asistencia = Esquemas['AsistenciaOriginal'];
export type Asistencias = Esquemas['HistorialAsistencia'];
export type RegistroSimulado = Esquemas['ObservacionClinica'];
export type AtencionSimulada = Esquemas['AtencionClinica'];
export type ResultadoExamen = Esquemas['ResultadoClinico'];
export type FichaClinicaDemo = Esquemas['FichaClinicaDemo'];

// Registro de atención (FE-09 / BE-11, contrato v1.2.0). Toda nota es ficticia.
/** v1.3 propuesto (BE-13) agrega la especialidad de la cita; con un servidor v1.2 puede faltar. */
export type AtencionRegistrada = Omit<Esquemas['AtencionRegistrada'], 'especialidad'> & { especialidad?: Especialidad };
export type EstadoAtencion = Omit<Esquemas['EstadoAtencion'], 'atencion' | 'especialidad'> & {
  atencion: AtencionRegistrada | null;
  especialidad?: Especialidad;
};
export type RegistroAtencion = Esquemas['RegistroAtencion'];
/** Límites de RegistroAtencion en el contrato v1.2.0 (caracteres), para contadores y maxlength. */
export const LIMITES_ATENCION = { motivo: 1000, hallazgos: 4000, resultado: 2000, observaciones: 2000 } as const;

/**
 * FE-11 (BE-12): GET /api/citas/buscar de la propuesta de contrato v1.3, aún no aprobada en contracts/.
 * Tipos generados de backend/openapi-v1.3.proposed.json en esquema-v14.ts. Solo lectura: no trae version
 * ni accionesPermitidas, así que nunca sirve para cambiar una cita.
 */
export type CitaBusqueda = EsquemasPropuesta['CitaBusqueda'];
export type PaginaCitas = EsquemasPropuesta['PaginaCitas'];

/** FE-15 (BE-18, propuesta v1.4): avisos persistentes del médico. creadaEn es hora real; cita.inicio, la de la agenda. */
export type NotificacionMedica = EsquemasPropuesta['NotificacionMedica'];
export type PaginaNotificaciones = EsquemasPropuesta['PaginaNotificaciones'];
export type ResumenNotificaciones = EsquemasPropuesta['ResumenNotificaciones'];
export type LecturaNotificacion = EsquemasPropuesta['LecturaNotificacion'];
