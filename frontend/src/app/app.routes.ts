import type { Routes } from '@angular/router';
import { AgendaComponent } from './paginas/agenda/agenda.component';
import { EnPreparacionComponent } from './paginas/en-preparacion.component';
import { NoEncontradaComponent } from './paginas/no-encontrada.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'agenda' },
  // Nombre que usa el API en las rutas sugeridas de los escenarios.
  { path: 'operaciones', redirectTo: 'agenda' },
  {
    path: 'agenda',
    title: 'Agenda · MediSlot',
    component: AgendaComponent,
  },
  {
    path: 'cupos',
    title: 'Cupos liberados · MediSlot',
    component: EnPreparacionComponent,
    data: {
      titulo: 'Cupos liberados',
      descripcion: 'Aquí se ofrecerán los cupos cancelados a tiempo a pacientes de la lista de espera.',
    },
  },
  {
    path: 'panel',
    title: 'Panel de jefatura · MediSlot',
    component: EnPreparacionComponent,
    data: {
      titulo: 'Panel de jefatura',
      descripcion: 'Aquí se medirán los cupos liberados, los recuperados y la capacidad perdida.',
    },
  },
  {
    path: 'recordatorios',
    title: 'Recordatorios · MediSlot',
    component: EnPreparacionComponent,
    data: {
      titulo: 'Recordatorios',
      descripcion: 'Aquí se registrarán los contactos a pacientes con inasistencias repetidas.',
    },
  },
  {
    path: 'demo',
    title: 'Escenarios demo · MediSlot',
    component: EnPreparacionComponent,
    data: {
      titulo: 'Escenarios demo',
      descripcion: 'Aquí se prepararán los casos de aceptación sobre un conjunto de datos aislado.',
    },
  },
  {
    path: '**',
    title: 'Página no encontrada · MediSlot',
    component: NoEncontradaComponent,
  },
];
