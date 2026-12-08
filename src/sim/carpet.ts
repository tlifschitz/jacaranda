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

  /** Agrega una flor ya apoyada, descrita valor por valor. */
  put(x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number, size: number, seed: number, landed: number): void {
    const k = (this.head = (this.head + 1) % this.capacity);
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    this.quat[k * 4] = qx; this.quat[k * 4 + 1] = qy; this.quat[k * 4 + 2] = qz; this.quat[k * 4 + 3] = qw;
    this.misc[k * 4] = size; this.misc[k * 4 + 1] = seed; this.misc[k * 4 + 2] = landed; this.misc[k * 4 + 3] = 0;
    if (this.count < this.capacity) this.count++;
    this.version++;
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
