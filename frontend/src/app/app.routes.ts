import type { Routes } from '@angular/router';
import { AgendaComponent } from './paginas/agenda/agenda.component';
import { CuposComponent } from './paginas/cupos/cupos.component';
import { DemoComponent } from './paginas/demo/demo.component';
import { EsperaComponent } from './paginas/espera/espera.component';
import { NoEncontradaComponent } from './paginas/no-encontrada.component';
import { PanelComponent } from './paginas/panel/panel.component';
import { RecordatoriosComponent } from './paginas/recordatorios/recordatorios.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'agenda' },
  {
    path: 'agenda',
    title: 'Agenda · MediSlot',
    component: AgendaComponent,
  },
  {
    path: 'espera',
    title: 'Lista de espera · MediSlot',
    component: EsperaComponent,
  },
  {
    path: 'cupos',
    title: 'Cupos liberados · MediSlot',
    component: CuposComponent,
  },
  {
    path: 'panel',
    title: 'Panel de jefatura · MediSlot',
    component: PanelComponent,
  },
  {
    path: 'recordatorios',
    title: 'Recordatorios · MediSlot',
    component: RecordatoriosComponent,
  },
  {
    path: 'demo',
    title: 'Escenarios demo · MediSlot',
    component: DemoComponent,
  },
  {
    path: '**',
    title: 'Página no encontrada · MediSlot',
    component: NoEncontradaComponent,
  },
];
