import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../api/api.service';
import { describirError } from '../../api/errores';
import { AuthService } from '../../core/auth.service';
import { AvisoErrorComponent } from '../../core/aviso-error.component';
import { nombrePaciente, texto } from '../../core/clinica';
import { fechaCorta } from '../../core/fechas';
import { HistorialOriginalComponent } from './historial-original.component';

/** Identificación y datos administrativos (ficticios) más el historial original. Secretaría y médico. */
@Component({
  selector: 'app-paciente',
  imports: [RouterLink, AvisoErrorComponent, HistorialOriginalComponent],
  templateUrl: './paciente.component.html',
  styleUrl: './pacientes.css',
})
export class PacienteComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  /** Código del paciente, desde la ruta /pacientes/:id. */
  readonly id = input('');

  protected readonly resumen = rxResource({
    request: () => this.id() || undefined,
    loader: ({ request }) => this.api.resumenPaciente(request!),
  });
  protected readonly historial = rxResource({
    request: () => this.id() || undefined,
    loader: ({ request }) => this.api.asistencias(request!),
  });

  protected readonly error = computed(() => {
    const e = this.resumen.error() ?? this.historial.error();
    return e ? describirError(e) : null;
  });
  protected readonly esMedico = computed(() => this.auth.rol() === 'medico');
  protected readonly nombre = computed(() => nombrePaciente(this.resumen.value()));

  protected readonly datos = computed(() => {
    const r = this.resumen.value();
    if (!r) return null;
    return {
      personales: [
        ['Código de paciente', r.pacienteId],
        ['Nombres', texto(r.nombres)],
        ['Apellidos', texto([r.apellidoPaterno, r.apellidoMaterno].filter(Boolean).join(' '))],
        ['Edad', r.edad === null ? texto(null) : `${r.edad} años`],
        ['Fecha de nacimiento', r.fechaNacimiento ? fechaCorta(r.fechaNacimiento) : texto(null)],
        ['Comuna', texto(r.comuna)],
      ],
      administrativos: [
        ['Identificador de ficha', texto(r.identificadorFicha)],
        ['Tipo de identificador', texto(r.tipoIdentificadorCodigo)],
        ['Previsión', texto(r.prevision)],
        ['Teléfono', texto(r.contacto?.telefono)],
        ['Correo', texto(r.contacto?.correo)],
        ['Preferencia de contacto', texto(r.contacto?.preferencia)],
      ],
    };
  });

  protected recargar(): void {
    this.resumen.reload();
    this.historial.reload();
  }
}
