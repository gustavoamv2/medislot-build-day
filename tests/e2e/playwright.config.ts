import { defineConfig } from '@playwright/test';

const API = process.env['MEDISLOT_API_URL'] ?? 'http://127.0.0.1:5083';
const APP = 'http://localhost:4310';

export default defineConfig({
  testMatch: '*.spec.ts',
  // Todas las pruebas comparten los datos y el reloj del API demo: van de a una y sin reintentos que oculten fallos.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: !!process.env['CI'],
  globalTeardown: './restaurar-demo.ts',
  metadata: { api: API },
  use: {
    baseURL: APP,
    channel: process.env['E2E_CANAL'] ?? 'chrome',
    // La app es local: sin esto, en redes corporativas Chrome busca un proxy ~20 s en cada prueba.
    launchOptions: { args: ['--no-proxy-server'] },
    viewport: { width: 1366, height: 768 },
    locale: 'es-CL',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node node_modules/@angular/cli/bin/ng.js serve --configuration integration --port 4310',
    cwd: '../../frontend',
    url: APP,
    env: { MEDISLOT_API_URL: API, NG_CLI_ANALYTICS: 'false' },
    timeout: 180_000,
  },
});
