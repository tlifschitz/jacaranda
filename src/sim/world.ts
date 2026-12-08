import { Flowers, FlowerParams, defaultFlowerParams } from './flowers';
import { Rng } from './rng';
import { WindParams, defaultWind, gustAt } from './wind';

/**
 * El mundo simulado. No conoce el renderer: avanza con paso fijo y expone su
 * estado. La dirección artística puede cambiar por completo sin tocar esto.
 */
export interface WorldParams {
  seed: number;
  capacity: number;
  /** Paso fijo de simulación, s. */
  dt: number;
  /** Zona de desprendimiento (provisoria hasta que exista el árbol). */
  canopy: { x: number; z: number; radius: number; yMin: number; yMax: number };
  /** Flores por segundo en calma. */
  dropRate: number;
  /** Cuánto multiplica una ráfaga plena el desprendimiento. */
  gustBoost: number;
  /** Segundos simulados antes de mostrar la escena: al entrar ya está viva. */
  prewarm: number;
  wind: WindParams;
  flower: FlowerParams;
}

export const defaultWorld: WorldParams = {
  seed: 20261208,
  capacity: 1500,
  dt: 1 / 120,
  canopy: { x: 0, z: 0, radius: 4.2, yMin: 3.2, yMax: 6.5 },
  dropRate: 0.42,
  gustBoost: 9,
  prewarm: 1200,
  wind: defaultWind,
  flower: defaultFlowerParams,
};

export class World {
  readonly flowers: Flowers;
  time = 0;
  private rng: Rng;
  private acc = 0;

  constructor(public params: WorldParams = defaultWorld) {
    this.rng = new Rng(params.seed);
    this.flowers = new Flowers(params.capacity, params.flower, this.rng);
    this.time = this.pickStart();
    const steps = Math.round(params.prewarm / params.dt);
    for (let i = 0; i < steps; i++) this.step();
  }

  /**
   * Cada semilla empieza en otro momento del viento, para que ninguna visita
   * repita a otra. Se evita que la entrada coincida con una pausa larga: quien
   * llega tiene que ver caer algo en los primeros segundos.
   */
  private pickStart(): number {
    const p = this.params;
    let best = 0;
    let bestRate = -1;
    for (let k = 0; k < 12; k++) {
      const start = this.rng.range(0, 20000);
      let sum = 0;
      for (let j = 0; j < 20; j++) sum += this.rateAt(start + p.prewarm + j);
      const mean = sum / 20;
      if (mean > bestRate) {
        bestRate = mean;
        best = start;
      }
      if (mean >= 1.2) break;
    }
    return best;
  }

  /** Flores por segundo que se desprenden en el instante t. */
  rateAt(t: number): number {
    const p = this.params;
    const gust = gustAt(p.wind, p.canopy.x, p.canopy.z, t);
    const mood = 0.5 + 0.5 * Math.sin(0.021 * t + 1.1) * Math.sin(0.0083 * t);
    return p.dropRate * (0.3 + 1.4 * mood * mood) * (1 + p.gustBoost * gust);
  }

  /** Avanza el tiempo real transcurrido, en pasos fijos. */
  advance(elapsed: number): void {
    // Si la pestaña estuvo oculta no se intenta recuperar el tiempo perdido.
    this.acc += Math.min(elapsed, 0.1);
    const dt = this.params.dt;
    while (this.acc >= dt) {
      this.step();
      this.acc -= dt;
    }
  }

  private step(): void {
    const p = this.params;
    const t = this.time;
    this.shed(t, p.dt);
    this.flowers.step(p.dt, t, p.wind);
    this.time = t + p.dt;
  }

  /**
   * Desprendimiento: un proceso al azar cuyo ritmo sigue al viento y a una
   * "disposición" lenta del árbol. Deja pausas largas y rachas breves.
   */
  private shed(t: number, dt: number): void {
    const p = this.params;
    const c = p.canopy;
    if (this.rng.next() >= this.rateAt(t) * dt) return;

    // A veces se sueltan varias juntas desde el mismo racimo.
    const n = this.rng.next() < 0.12 ? 2 + Math.floor(this.rng.next() * 2) : 1;
    const a = this.rng.next() * Math.PI * 2;
    const r = c.radius * Math.sqrt(this.rng.next());
    const x = c.x + Math.cos(a) * r;
    const z = c.z + Math.sin(a) * r;
    const y = this.rng.range(c.yMin, c.yMax);
    for (let k = 0; k < n; k++) {
      this.flowers.spawn(
        x + (k ? this.rng.gauss() * 0.06 : 0),
        y + (k ? this.rng.gauss() * 0.06 : 0),
        z + (k ? this.rng.gauss() * 0.06 : 0),
        t,
      );
    }
  }
}
