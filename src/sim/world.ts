import { Carpet } from './carpet';
import { Flowers, FlowerParams, REST_TILT, defaultFlowerParams } from './flowers';
import { Rng } from './rng';
import type { Tree } from './tree';
import { WindParams, defaultWind, gustAt, headingAt, windAt } from './wind';

/**
 * El mundo simulado. No conoce el renderer: avanza con paso fijo y expone su
 * estado. La dirección artística puede cambiar por completo sin tocar esto.
 */
export interface WorldParams {
  seed: number;
  /** Lugar para flores vivas: en el aire o recién caídas. */
  capacity: number;
  /** Lugar para flores ya pegadas al piso. */
  carpetCapacity: number;
  /** Paso fijo de simulación, s. */
  dt: number;
  /** Flores por segundo en calma. */
  dropRate: number;
  /** Cuánto multiplica una ráfaga plena el desprendimiento. */
  gustBoost: number;
  /**
   * Segundos de pasado con que arranca la alfombra. Es menos que lo que dura
   * una flor en el suelo, así que el piso sigue cubriéndose durante la visita.
   */
  past: number;
  /** Segundos simulados en detalle antes de mostrar la escena: al entrar ya está viva. */
  prewarm: number;
  wind: WindParams;
  flower: FlowerParams;
}

export const defaultWorld: WorldParams = {
  seed: 20261208,
  capacity: 800,
  carpetCapacity: 26000,
  dt: 1 / 120,
  dropRate: 0.8,
  gustBoost: 9,
  past: 4500,
  prewarm: 240,
  wind: defaultWind,
  flower: defaultFlowerParams,
};

export class World {
  readonly flowers: Flowers;
  readonly carpet: Carpet;
  time = 0;
  private rng: Rng;
  private acc = 0;
  private push = [0, 0, 0];

  constructor(public params: WorldParams, private tree: Tree) {
    this.rng = new Rng(params.seed);
    this.carpet = new Carpet(params.carpetCapacity);
    this.flowers = new Flowers(params.capacity, params.flower, this.rng, this.carpet);
    this.time = this.pickStart();
    this.layPast();
    // El pasado se simula con un paso más grueso: nadie lo vio en detalle.
    const coarse = params.dt * 3;
    const steps = Math.round(params.prewarm / coarse);
    for (let i = 0; i < steps; i++) this.step(coarse);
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

  /**
   * El pasado lejano no se simula flor por flor: se resume. Para cada tramo
   * de ese pasado se apoyan tantas flores como habrían caído con el viento de
   * ese momento, bajo el racimo del que salieron y corridas hacia donde
   * soplaba. Ya están pegadas al piso, así que nadie las vio caer ni rodar.
   */
  private layPast(): void {
    const p = this.params;
    const f = p.flower;
    const { tips, pos } = this.tree;
    const rng = this.rng;
    const bin = 5;
    for (let age = p.past; age > f.freshTime; age -= bin) {
      const t = this.time + p.prewarm - age;
      // 1.18: a veces se sueltan dos o tres juntas.
      const expected = this.rateAt(t) * bin * 1.18;
      const n = Math.floor(expected) + (rng.next() < expected % 1 ? 1 : 0);
      const h = headingAt(p.wind, t);
      for (let k = 0; k < n; k++) {
        const tip = tips[Math.floor(rng.next() * tips.length)];
        const drift = 0.4 + Math.abs(rng.gauss()) * 0.9;
        const a = h + rng.gauss() * 0.4;
        const x = pos[tip * 3] + Math.cos(a) * drift + rng.gauss() * 0.45;
        const z = pos[tip * 3 + 2] + Math.sin(a) * drift + rng.gauss() * 0.45;
        const size = f.size * (1 + f.sizeJitter * (rng.next() * 2 - 1));
        // Acostada hacia cualquier lado, con la boca algo levantada.
        const az = rng.next() * Math.PI * 2;
        const tilt = REST_TILT * (0.6 + 0.8 * rng.next());
        const ax = Math.cos(tilt) * Math.cos(az), ay = Math.sin(tilt), azz = Math.cos(tilt) * Math.sin(az);
        // Rotación que lleva el eje (0,1,0) a (ax, ay, azz).
        const w = 1 + ay;
        const l = 1 / Math.hypot(azz, -ax, w);
        this.carpet.put(x, f.restHeight * (size / f.size), z, azz * l, 0, -ax * l, w * l, size, rng.next(), t + rng.next() * bin);
      }
    }
  }

  /** Flores por segundo que se desprenden en el instante t. */
  rateAt(t: number): number {
    const p = this.params;
    const gust = gustAt(p.wind, 0, 0, t);
    const mood = 0.5 + 0.5 * Math.sin(0.021 * t + 1.1) * Math.sin(0.0083 * t);
    return p.dropRate * (0.6 + 1.2 * mood * mood) * (1 + p.gustBoost * gust);
  }

  /** Avanza el tiempo real transcurrido, en pasos fijos. */
  advance(elapsed: number): void {
    // Si la pestaña estuvo oculta no se intenta recuperar el tiempo perdido.
    this.acc += Math.min(elapsed, 0.1);
    const dt = this.params.dt;
    while (this.acc >= dt) {
      this.step(dt);
      this.acc -= dt;
    }
  }

  private step(dt: number): void {
    const p = this.params;
    const t = this.time;
    this.shed(t, dt);
    this.flowers.step(dt, t, p.wind);
    this.time = t + dt;
  }

  /**
   * Desprendimiento: un proceso al azar cuyo ritmo sigue al viento y a una
   * "disposición" lenta del árbol. Deja pausas largas y rachas breves.
   */
  private shed(t: number, dt: number): void {
    const p = this.params;
    if (this.rng.next() >= this.rateAt(t) * dt) return;

    // A veces se sueltan varias juntas desde el mismo racimo.
    const n = this.rng.next() < 0.12 ? 2 + Math.floor(this.rng.next() * 2) : 1;
    // Se sueltan donde el viento sacude más: el frente de una ráfaga deja una
    // estela de flores a su paso en lugar de soltarlas parejo en toda la copa.
    const { tips, pos } = this.tree;
    let x = 0, y = 0, z = 0, best = -1;
    for (let k = 0; k < 4; k++) {
      const tip = tips[Math.floor(this.rng.next() * tips.length)];
      const cx = pos[tip * 3], cz = pos[tip * 3 + 2];
      const score = (0.08 + gustAt(p.wind, cx, cz, t)) * this.rng.next();
      if (score > best) {
        best = score;
        x = cx;
        y = pos[tip * 3 + 1];
        z = cz;
      }
    }
    // En algún lugar del racimo que cuelga de esa punta.
    x += this.rng.gauss() * 0.1;
    y += this.rng.range(0, 0.3);
    z += this.rng.gauss() * 0.1;
    // La rama que la suelta se estaba moviendo con el viento.
    windAt(p.wind, x, y, z, t, this.push);
    for (let k = 0; k < n; k++) {
      this.flowers.spawn(
        x + (k ? this.rng.gauss() * 0.06 : 0),
        y + (k ? this.rng.gauss() * 0.06 : 0),
        z + (k ? this.rng.gauss() * 0.06 : 0),
        t,
        this.push[0] * 0.35,
        this.push[2] * 0.35,
      );
    }
  }
}
