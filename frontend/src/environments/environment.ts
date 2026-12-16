import type { HttpInterceptorFn } from '@angular/common/http';

// Producción e integración: API real, sin mocks en el bundle.
export const environment = {
  mocks: false,
  interceptores: [] as HttpInterceptorFn[],
};
