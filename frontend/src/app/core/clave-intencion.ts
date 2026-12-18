/** Misma intención, misma clave: reintentar no puede ejecutar la operación dos veces. */
export class ClaveIntencion {
  private huella = '';
  private clave = '';

  para(...partes: (string | number)[]): string {
    const huella = JSON.stringify(partes);
    if (this.huella !== huella) {
      this.huella = huella;
      this.clave = crypto.randomUUID();
    }
    return this.clave;
  }

  /** Tras un éxito, repetir la misma acción es una intención nueva. */
  olvidar(): void {
    this.huella = '';
  }
}
