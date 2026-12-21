import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  Agenda, Asistencias, LecturaNotificacion, PaginaCitas, PaginaNotificaciones, ResumenNotificaciones, Candidatos, EstadoAtencion, FichaClinicaDemo, PacienteResumen, RegistroAtencion, Catalogos, Cupo, Escenario, EscenarioResult, FiltrosAgenda, ListaEspera, Oferta, Recordatorio, Reloj,
  Reportes, RespuestaOferta, RespuestaOfertaResult, ResultadoRecordatorio, TransicionRequest, TransicionResponse,
  Usuario,
} from './modelos';

export interface Periodo {
  desde: string;
  hasta: string;
  centroId: string;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  usuarios(): Observable<Usuario[]> {
    return this.http.get<Usuario[]>('/api/secretarias');
  }

  catalogos(): Observable<Catalogos> {
    return this.http.get<Catalogos>('/api/catalogos');
  }

  reloj(): Observable<Reloj> {
    return this.http.get<Reloj>('/api/sistema/reloj');
  }

  agenda(filtros: FiltrosAgenda): Observable<Agenda> {
    const params = Object.fromEntries(
      Object.entries(filtros).filter((par): par is [string, string] => Boolean(par[1])),
    );
    return this.http.get<Agenda>('/api/agenda', { params });
  }

  /** La clave identifica la intención del usuario: un reintento debe reutilizarla. */
  transicionar(
    citaId: string, cuerpo: TransicionRequest, actorId: string, clave: string,
  ): Observable<TransicionResponse> {
    return this.enviar(`/api/citas/${encodeURIComponent(citaId)}/transiciones`, cuerpo, actorId, clave);
  }

  /** Propuesta del frontend, aún fuera del contrato: ver ListaEspera en modelos.ts. */
  listaEspera(centroId: string): Observable<ListaEspera> {
    return this.http.get<ListaEspera>('/api/lista-espera', { params: { centroId } });
  }

  cupos(fecha: string, centroId: string): Observable<Cupo[]> {
    return this.http.get<Cupo[]>('/api/cupos', { params: { fecha, centroId } });
  }

  candidatos(cupoId: string): Observable<Candidatos> {
    return this.http.get<Candidatos>(`/api/cupos/${encodeURIComponent(cupoId)}/candidatos`);
  }

  ofertasDe(cupoId: string): Observable<Oferta[]> {
    return this.http.get<Oferta[]>(`/api/cupos/${encodeURIComponent(cupoId)}/ofertas`);
  }

  ofrecer(cupoId: string, pacienteId: string, actorId: string, clave: string): Observable<Oferta> {
    return this.enviar(`/api/cupos/${encodeURIComponent(cupoId)}/ofertas`, { pacienteId }, actorId, clave);
  }

  responderOferta(
    ofertaId: string, respuesta: RespuestaOferta, actorId: string, clave: string,
  ): Observable<RespuestaOfertaResult> {
    return this.enviar(`/api/ofertas/${encodeURIComponent(ofertaId)}/respuesta`, { respuesta }, actorId, clave);
  }

  historialOfertas(periodo: Periodo): Observable<Oferta[]> {
    return this.http.get<Oferta[]>('/api/ofertas', { params: { ...periodo } });
  }

  reporte(periodo: Periodo): Observable<Reportes> {
    return this.http.get<Reportes>('/api/reportes/cupos', { params: { ...periodo } });
  }

  recordatorios(fecha: string, centroId: string): Observable<Recordatorio[]> {
    return this.http.get<Recordatorio[]>('/api/recordatorios', { params: { fecha, centroId } });
  }

  registrarRecordatorio(
    citaId: string, resultado: ResultadoRecordatorio, actorId: string, clave: string,
  ): Observable<Recordatorio> {
    return this.enviar(`/api/recordatorios/${encodeURIComponent(citaId)}`, { resultado }, actorId, clave);
  }

  /** FE-07 (propuesta de Codex, fuera del contrato v1.0.1): solo las citas del profesional de la sesión. */
  agendaMedico(fecha: string, centroId: string): Observable<Agenda> {
    return this.http.get<Agenda>('/api/medicos/me/agenda', { params: { fecha, centroId } });
  }

  resumenPaciente(id: string): Observable<PacienteResumen> {
    return this.http.get<PacienteResumen>(`/api/pacientes/${encodeURIComponent(id)}/resumen`);
  }

  asistencias(id: string): Observable<Asistencias> {
    return this.http.get<Asistencias>(`/api/pacientes/${encodeURIComponent(id)}/asistencias`);
  }

  /** El servidor solo la entrega al médico con relación asistencial y audita cada lectura. */
  ficha(id: string): Observable<FichaClinicaDemo> {
    return this.http.get<FichaClinicaDemo>(`/api/pacientes/${encodeURIComponent(id)}/ficha`);
  }

  /** FE-15 (BE-18): avisos del médico de la sesión; el servidor decide qué ve cada uno. */
  resumenNotificaciones(): Observable<ResumenNotificaciones> {
    return this.http.get<ResumenNotificaciones>('/api/notificaciones/resumen');
  }

  notificaciones(soloNoLeidas: boolean, pagina: number, tamanoPagina: number): Observable<PaginaNotificaciones> {
    return this.http.get<PaginaNotificaciones>('/api/notificaciones', {
      params: { soloNoLeidas: String(soloNoLeidas), pagina: String(pagina), tamanoPagina: String(tamanoPagina) },
    });
  }

  /** Idempotente en el servidor: repetir conserva la primera fecha de lectura. El CSRF lo agrega el interceptor. */
  leerNotificacion(id: string): Observable<LecturaNotificacion> {
    return this.http.patch<LecturaNotificacion>(`/api/notificaciones/${encodeURIComponent(id)}/leer`, null);
  }

  /** FE-11 (BE-12, v1.3 propuesto): citas de la agenda autorizada, sin fechas implícitas. */
  buscarCitas(q: string, centroId: string, pagina: number, tamanoPagina: number): Observable<PaginaCitas> {
    return this.http.get<PaginaCitas>('/api/citas/buscar', {
      params: { q, centroId, pagina: String(pagina), tamanoPagina: String(tamanoPagina) },
    });
  }

  /** FE-09 (BE-11, propuesto): estado de la atención de una cita del médico de la sesión. */
  estadoAtencion(citaId: string): Observable<EstadoAtencion> {
    return this.http.get<EstadoAtencion>(`/api/citas/${encodeURIComponent(citaId)}/atencion`);
  }

  /** Guarda la nota final y cierra la cita como atendida en una sola operación del servidor. */
  registrarAtencion(citaId: string, cuerpo: RegistroAtencion, actorId: string, clave: string): Observable<EstadoAtencion> {
    return this.enviar(`/api/citas/${encodeURIComponent(citaId)}/atencion`, cuerpo, actorId, clave);
  }

  escenarios(): Observable<Escenario[]> {
    return this.http.get<Escenario[]>('/api/demo/escenarios');
  }

  prepararEscenario(id: string, actorId: string, clave: string): Observable<EscenarioResult> {
    return this.enviar(`/api/demo/escenarios/${encodeURIComponent(id)}`, null, actorId, clave);
  }

  reiniciarDemo(actorId: string, clave: string): Observable<EscenarioResult> {
    return this.enviar('/api/demo/reiniciar', null, actorId, clave);
  }

  moverReloj(ahora: string, actorId: string, clave: string): Observable<Reloj> {
    return this.enviar('/api/demo/reloj', { ahora }, actorId, clave);
  }

  private enviar<T>(url: string, cuerpo: unknown, actorId: string, clave: string): Observable<T> {
    return this.http.post<T>(url, cuerpo, {
      headers: { 'X-Usuario-Id': actorId, 'Idempotency-Key': clave },
    });
  }
}
