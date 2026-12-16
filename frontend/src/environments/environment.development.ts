import { mockApiInterceptor } from '../app/mocks/mock-api.interceptor';

// Solo `ng serve` / `ng build --configuration development`.
export const environment = {
  mocks: true,
  interceptores: [mockApiInterceptor],
};
