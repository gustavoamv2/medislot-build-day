import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Sesión y perfiles (FE-06) contra el API clínico de Codex. Solo lectura e ingreso:
 * no reinicia datos, así que no lleva el globalTeardown de la suite de criterios.
 */
const API = process.env['MEDISLOT_API_URL'] ?? 'http://127.0.0.1:5088';
const APP = 'http://localhost:4311';

export default defineConfig({
  ...base,
  testMatch: ['sesion.spec.ts', 'clinica.spec.ts', 'calidad-clinica.spec.ts', 'atencion.spec.ts', 'notificaciones.spec.ts', 'multicentro-autoria.spec.ts'],
  globalTeardown: undefined,
  metadata: { api: API },
  use: { ...base.use, baseURL: APP },
  webServer: {
    command: 'node node_modules/@angular/cli/bin/ng.js serve --configuration integration --port 4311',
    cwd: '../../frontend',
    url: APP,
    env: { MEDISLOT_API_URL: API, NG_CLI_ANALYTICS: 'false' },
    timeout: 180_000,
  },
});
