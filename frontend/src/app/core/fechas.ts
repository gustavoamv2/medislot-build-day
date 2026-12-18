// Solo presentación. Las reglas que dependen del tiempo viven en el backend.

/** Fecha AAAA-MM-DD de un instante en la zona del centro. */
export function fechaEnZona(instante: string, zona: string): string {
  // El locale en-CA entrega AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(instante));
}

export function horaEnZona(instante: string, zona: string): string {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(instante));
}

/** "miércoles 16 de diciembre de 2026" a partir de AAAA-MM-DD. */
export function fechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(`${fecha}T00:00:00Z`)).replace(',', '');
}

/** Suma días de calendario a AAAA-MM-DD. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** 125 → "2 h 5 min". Desde un día completo omite los minutos. */
export function duracion(minutos: number): string {
  const [d, h, m] = [Math.floor(minutos / 1440), Math.floor(minutos / 60) % 24, minutos % 60];
  const partes = d ? [`${d} d`, h && `${h} h`] : [h && `${h} h`, (m || !h) && `${m} min`];
  return partes.filter(Boolean).join(' ');
}

/** "17-12-2026 09:05" en la zona del centro. */
export function fechaHora(instante: string, zona: string): string {
  return `${fechaCorta(fechaEnZona(instante, zona))} ${horaEnZona(instante, zona)}`;
}

/** AAAA-MM-DD a DD-MM-AAAA. */
export function fechaCorta(fecha: string): string {
  return fecha.split('-').reverse().join('-');
}
