import type { components, operations } from './esquema';

type Esquemas = components['schemas'];

export type Agenda = Esquemas['Agenda'];
export type Candidatos = Esquemas['Candidatos'];
export type Catalogos = Esquemas['Catalogos'];
export type Centro = Esquemas['Centro'];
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
