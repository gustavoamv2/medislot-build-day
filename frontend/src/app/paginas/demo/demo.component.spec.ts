import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { Escenario } from '../../api/modelos';
import { montarPagina, problema } from '../pagina.prueba';
import { DemoComponent } from './demo.component';

const escenario: Escenario = {
  id: 'CA3', titulo: 'Cancelación tardía', descripcion: 'Cancela CIT-0068.', reloj: '2026-12-17T09:30:00-03:00',
};
const reloj = (ahora: string) => ({ ahora, zona: 'America/Santiago', modoDemo: true });

describe('DemoComponent', () => {
  let p: Awaited<ReturnType<typeof montarPagina<DemoComponent>>>;
  const montar = async () => {
    p = await montarPagina(DemoComponent);
    p.servidor.expectOne('/api/demo/escenarios').flush([escenario]);
    await p.asentar();
  };

  it('prepara el escenario tras confirmar, adopta su hora y abre el caso sugerido', async () => {
    await montar();
    expect(p.raiz.textContent).toContain('17-12-2026 09:30');
    p.sesion.elegirFecha('2026-12-25');
    p.boton('Preparar')!.click();
    p.servidor.expectNone('/api/demo/escenarios/CA3');
    await p.confirmar('Preparar escenario');
    const enviada = p.servidor.expectOne('/api/demo/escenarios/CA3');
    expect(enviada.request.method).toBe('POST');
    enviada.flush({ reloj: reloj(escenario.reloj), rutaSugerida: '/operaciones?cita=CIT-0068', casoId: 'CA3' });
    await p.asentar();
    expect(p.sesion.reloj()?.ahora).toBe(escenario.reloj);
    expect(p.sesion.fecha()).toBe('2026-12-17');
    const navegar = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    p.boton('Abrir el caso')!.click();
    expect(navegar).toHaveBeenCalledOnceWith('/operaciones?cita=CIT-0068');
  });

  it('adelanta el reloj pidiéndolo al servidor, con una clave por cada avance', async () => {
    await montar();
    p.boton('Adelantar 30 min')!.click();
    const primera = p.servidor.expectOne('/api/demo/reloj');
    expect(Date.parse(primera.request.body.ahora)).toBe(Date.parse('2026-12-17T09:30:00-03:00'));
    expect(p.sesion.reloj()?.ahora).toBe('2026-12-17T09:00:00-03:00');
    primera.flush(reloj('2026-12-17T09:30:00-03:00'));
    await p.asentar();
    expect(p.sesion.reloj()?.ahora).toBe('2026-12-17T09:30:00-03:00');
    p.boton('Adelantar 30 min')!.click();
    const segunda = p.servidor.expectOne('/api/demo/reloj');
    expect(segunda.request.headers.get('Idempotency-Key')).not.toBe(primera.request.headers.get('Idempotency-Key'));
  });

  it('reinicia solo tras confirmar, y cada reinicio usa una clave nueva', async () => {
    await montar();
    const claves: (string | null)[] = [];
    for (let i = 0; i < 2; i++) {
      p.boton('Reiniciar datos')!.click();
      await p.confirmar('Reiniciar');
      const enviada = p.servidor.expectOne('/api/demo/reiniciar');
      claves.push(enviada.request.headers.get('Idempotency-Key'));
      enviada.flush({ reloj: reloj('2026-12-16T12:00:00-03:00'), rutaSugerida: '/operaciones', casoId: null });
      await p.asentar();
    }
    expect(claves[0]).not.toBe(claves[1]);
    expect(p.sesion.fecha()).toBe('2026-12-16');
  });

  it('muestra el rechazo del servidor', async () => {
    await montar();
    p.boton('Adelantar 30 min')!.click();
    p.servidor.expectOne('/api/demo/reloj').flush(...problema('No se puede retroceder el reloj.', 409));
    await p.asentar();
    expect(p.raiz.querySelector('[role=alert]')?.textContent).toContain('No se puede retroceder el reloj.');
  });
});
