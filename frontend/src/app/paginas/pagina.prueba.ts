import { OverlayContainer } from '@angular/cdk/overlay';
import type { Type } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SesionService } from '../core/sesion.service';

/** Monta una página con sesión lista y un servidor de prueba. */
export async function montarPagina<T>(pagina: Type<T>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const sesion = TestBed.inject(SesionService);
  sesion.reloj.set({ ahora: '2026-12-17T09:00:00-03:00', zona: 'America/Santiago', modoDemo: true });
  sesion.usuario.set({ id: 'U1', nombre: 'Secretaria demo', rol: 'secretaria', centroId: 'CEN-01' });
  sesion.centroId.set('CEN-01');
  const servidor = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(pagina);
  const raiz: HTMLElement = fixture.nativeElement;

  // whenStable esperaría también las peticiones que siguen en curso.
  const asentar = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
    }
    fixture.detectChanges();
  };
  const boton = (texto: string, dentro: ParentNode = raiz) =>
    Array.from(dentro.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === texto);
  const confirmar = async (texto: string) => {
    boton(texto, TestBed.inject(OverlayContainer).getContainerElement())!.click();
    await asentar();
  };
  await asentar();
  return { sesion, servidor, fixture, raiz, asentar, boton, confirmar };
}

export const problema = (detail: string, status: number) =>
  [
    { title: 'Aviso', detail, status, codigo: 'X', correlationId: 'abc' },
    { status, statusText: 'Error' },
  ] as const;
