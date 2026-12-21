import type { Routes } from '@angular/router';
import type { Rol } from './api/modelos';
import { accesoGuard, inicioGuard, rolGuard, soloSinSesionGuard } from './core/acceso';
import { PERMISO_DEMO } from './core/auth.service';
import { LoginComponent } from './paginas/acceso/login.component';
import { SinPermisoComponent } from './paginas/acceso/sin-permiso.component';
import { AgendaComponent } from './paginas/agenda/agenda.component';
import { CuposComponent } from './paginas/cupos/cupos.component';
import { DemoComponent } from './paginas/demo/demo.component';
import { EsperaComponent } from './paginas/espera/espera.component';
import { NoEncontradaComponent } from './paginas/no-encontrada.component';
import { FichaComponent } from './paginas/pacientes/ficha.component';
import { PacienteComponent } from './paginas/pacientes/paciente.component';
import { PanelComponent } from './paginas/panel/panel.component';
import { RecordatoriosComponent } from './paginas/recordatorios/recordatorios.component';

/**
 * Las guardas solo ordenan la navegación; el servidor autoriza cada llamada (401/403).
 * Sin autenticación en el servidor (contrato v1.0.1) todas las secciones siguen disponibles.
 */
const protegida = (roles: Rol[], extra: { permiso?: string } = {}) => ({
  canActivate: [accesoGuard, rolGuard],
  data: { roles, ...extra },
});

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [inicioGuard], children: [] },
  {
    path: 'login',
    title: 'Ingresar · MediSlot',
    component: LoginComponent,
    canActivate: [soloSinSesionGuard],
  },
  {
    path: 'agenda',
    title: 'Agenda · MediSlot',
    component: AgendaComponent,
    ...protegida(['secretaria']),
  },
  {
    path: 'espera',
    title: 'Lista de espera · MediSlot',
    component: EsperaComponent,
    ...protegida(['secretaria']),
  },
  {
    path: 'cupos',
    title: 'Cupos liberados · MediSlot',
    component: CuposComponent,
    ...protegida(['secretaria']),
  },
  {
    path: 'recordatorios',
    title: 'Recordatorios · MediSlot',
    component: RecordatoriosComponent,
    ...protegida(['secretaria']),
  },
  {
    path: 'mi-agenda',
    title: 'Mi agenda · MediSlot',
    // Carga diferida: solo la abre el médico.
    loadComponent: () => import('./paginas/mi-agenda/mi-agenda.component').then((m) => m.MiAgendaComponent),
    ...protegida(['medico']),
  },
  {
    // FE-09 (propuesta BE-11): solo el médico de la cita; el servidor también lo exige.
    path: 'mi-agenda/citas/:id/atencion',
    title: 'Registrar atención · MediSlot',
    // Carga diferida: solo la usa el médico al cerrar una atención.
    loadComponent: () => import('./paginas/atencion/atencion.component').then((m) => m.AtencionComponent),
    ...protegida(['medico']),
  },
  {
    // FE-11: el servidor limita los resultados de cada perfil.
    path: 'pacientes',
    title: 'Buscar pacientes · MediSlot',
    loadComponent: () => import('./paginas/pacientes/buscar.component').then((m) => m.BuscarPacientesComponent),
    ...protegida(['secretaria', 'medico']),
  },
  {
    path: 'pacientes/:id',
    title: 'Paciente · MediSlot',
    component: PacienteComponent,
    ...protegida(['secretaria', 'medico']),
  },
  {
    // Solo médico: secretaría y jefatura nunca piden la ficha (el servidor también la niega y audita).
    path: 'pacientes/:id/ficha',
    title: 'Ficha clínica · MediSlot',
    component: FichaComponent,
    ...protegida(['medico']),
  },
  {
    path: 'panel',
    title: 'Panel de jefatura · MediSlot',
    component: PanelComponent,
    ...protegida(['jefatura']),
  },
  {
    path: 'demo',
    title: 'Escenarios demo · MediSlot',
    component: DemoComponent,
    ...protegida([], { permiso: PERMISO_DEMO }),
  },
  {
    path: 'sin-permiso',
    title: 'Sin permiso · MediSlot',
    component: SinPermisoComponent,
    canActivate: [accesoGuard],
  },
  {
    path: '**',
    title: 'Página no encontrada · MediSlot',
    component: NoEncontradaComponent,
    canActivate: [accesoGuard],
  },
];
