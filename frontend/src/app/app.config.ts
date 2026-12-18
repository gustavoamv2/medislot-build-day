import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { sesionInterceptor } from './core/acceso';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    // La sesión va primero para ver también las respuestas de los datos de prueba locales.
    provideHttpClient(withInterceptors([sesionInterceptor, ...environment.interceptores])),
  ],
};
