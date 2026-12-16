import type { components, operations } from './esquema';

type Esquemas = components['schemas'];

export type Agenda = Esquemas['Agenda'];
export type Catalogos = Esquemas['Catalogos'];
export type Centro = Esquemas['Centro'];
export type Cita = Esquemas['Cita'];
export type Cupo = Esquemas['Cupo'];
export type Especialidad = Esquemas['Especialidad'];
export type EstadoCita = Esquemas['EstadoCita'];
export type ProblemDetails = Esquemas['ProblemDetails'];
export type Reloj = Esquemas['Reloj'];
export type TransicionRequest = Esquemas['TransicionRequest'];
export type TransicionResponse = Esquemas['TransicionResponse'];
export type Usuario = Esquemas['Usuario'];

export type FiltrosAgenda = operations['obtenerAgenda']['parameters']['query'];
