import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-no-encontrada',
  imports: [RouterLink],
  template: `
    <h1>Página no encontrada</h1>
    <p>La dirección no corresponde a ninguna sección de MediSlot.</p>
    <p><a routerLink="/agenda">Ir a la agenda</a></p>
  `,
})
export class NoEncontradaComponent {}
