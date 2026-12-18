import { HttpErrorResponse } from '@angular/common/http';
import { describirError } from './errores';

describe('describirError', () => {
  it('usa el mensaje y la correlación de ProblemDetails', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        title: 'Conflicto', status: 409, detail: 'El cupo ya fue recuperado.',
        codigo: 'CUPO_NO_DISPONIBLE', correlationId: 'c-1',
      },
    });
    expect(describirError(error)).toEqual({
      titulo: 'Conflicto', detalle: 'El cupo ya fue recuperado.', correlationId: 'c-1',
    });
  });

  it('explica la falta de conexión', () => {
    const r = describirError(new HttpErrorResponse({ status: 0 }));
    expect(r.titulo).toBe('Sin conexión con el servidor');
  });

  it('no expone detalles técnicos de un cuerpo desconocido', () => {
    const r = describirError(new HttpErrorResponse({ status: 500, error: '<html>stack</html>' }));
    expect(r.titulo).toBe('No se pudo completar la operación');
    expect(r.detalle).not.toContain('stack');
  });
});
