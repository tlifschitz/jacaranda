/**
 * La alfombra: las flores que ya llevan un rato en el suelo.
 *
 * Una flor recién caída es un cuerpo vivo: el viento todavía puede moverla.
 * Pasado ese rato se aplasta, se pega al piso y pasa a la alfombra, donde ya
 * no se mueve más. Solo le queda marchitarse y deshacerse, y eso lo resuelve
 * el dibujo a partir del instante en que cayó.
 *
 * Como nada cambia una vez adentro, la alfombra puede tener muchas más flores
 * que las que están vivas: no cuestan simulación. Es un anillo: cuando se
 * llena, las entradas nuevas pisan a las más viejas, que para entonces ya se
 * deshicieron.
 */
export class Carpet {
  readonly pos: Float32Array;
  readonly quat: Float32Array;
  /** x: tamaño, y: semilla, z: instante en que cayó, w: libre. Igual que en Flowers. */
  readonly misc: Float32Array;
  /** Cuántas entradas se usaron alguna vez (hasta la capacidad). */
  count = 0;
  /** Sube con cada flor agregada; el renderer lo usa para saber qué volver a enviar. */
  version = 0;
  /** Última entrada escrita. */
  head = -1;

  constructor(readonly capacity: number) {
    this.pos = new Float32Array(capacity * 3);
    this.quat = new Float32Array(capacity * 4);
    this.misc = new Float32Array(capacity * 4);
  }

  add(pos: Float32Array, quat: Float32Array, misc: Float32Array, i: number): void {
    const k = (this.head = (this.head + 1) % this.capacity);
    this.pos.set(pos.subarray(i * 3, i * 3 + 3), k * 3);
    this.quat.set(quat.subarray(i * 4, i * 4 + 4), k * 4);
    this.misc.set(misc.subarray(i * 4, i * 4 + 4), k * 4);
    if (this.count < this.capacity) this.count++;
    this.version++;
  }
}
