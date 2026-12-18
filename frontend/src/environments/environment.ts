import type { HttpInterceptorFn } from '@angular/common/http';
import type { AccesoPrueba } from './acceso-prueba';

// Producción e integración: API real, sin mocks en el bundle.
export const environment = {
  mocks: false,
  interceptores: [] as HttpInterceptorFn[],
  accesoPrueba: null as AccesoPrueba | null,
};
