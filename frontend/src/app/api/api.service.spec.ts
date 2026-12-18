import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiService } from './api.service';

describe('ApiService', () => {
  it('envía a /api/agenda solo los filtros con valor', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(ApiService)
      .agenda({ fecha: '2026-12-16', centroId: 'CEN-01', boxId: undefined, estado: 'llego' })
      .subscribe();
    const { request } = TestBed.inject(HttpTestingController).expectOne((r) => r.url === '/api/agenda');
    expect(request.params.toString()).toBe('fecha=2026-12-16&centroId=CEN-01&estado=llego');
  });
});
