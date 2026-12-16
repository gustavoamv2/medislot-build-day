import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { Agenda, Catalogos, FiltrosAgenda, Reloj, TransicionRequest, TransicionResponse, Usuario } from './modelos';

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
    return this.http.post<TransicionResponse>(
      `/api/citas/${encodeURIComponent(citaId)}/transiciones`,
      cuerpo,
      { headers: { 'X-Usuario-Id': actorId, 'Idempotency-Key': clave } },
    );
  }
}
