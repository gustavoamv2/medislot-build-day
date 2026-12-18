import { CONTRASENA_DEMO, mockApiInterceptor } from '../app/mocks/mock-api.interceptor';
import type { AccesoPrueba } from './acceso-prueba';

// Solo `ng serve` / `ng build --configuration development`.
export const environment = {
  mocks: true,
  interceptores: [mockApiInterceptor],
  accesoPrueba: {
    usuarios: ['secretaria.demo', 'medico.demo', 'jefatura.demo'],
    contrasena: CONTRASENA_DEMO,
  } as AccesoPrueba | null,
};
