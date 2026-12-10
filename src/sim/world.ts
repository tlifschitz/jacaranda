import { Canopy, CanopyParams, defaultCanopy } from './canopy';
import { Carpet } from './carpet';
import { surfaceAt } from './ground';
import { Flowers, FlowerParams, REST_TILT, defaultFlowerParams } from './flowers';
import { Rng } from './rng';
import type { Tree } from './tree';
import { WindParams, defaultWind, gustAt, windAt } from './wind';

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
  /** Al empezar con el piso vacío: cuántas veces más seguido caen las flores en el primer instante. */
  rush: number;
  /** Segundos en que ese apuro se va apagando. */
  rushTime: number;
  /** Segundos simulados en detalle antes de mostrar la escena: al entrar ya está viva. */
  prewarm: number;
  wind: WindParams;
  flower: FlowerParams;
  canopy: CanopyParams;
}

export const defaultWorld: WorldParams = {
  seed: 20261208,
  capacity: 1500,
  carpetCapacity: 50000,
  dt: 1 / 120,
  dropRate: 0.8,
  gustBoost: 9,
  past: 4500,
  rush: 0,
  rushTime: 90,
  prewarm: 240,
  wind: defaultWind,
  flower: defaultFlowerParams,
  canopy: defaultCanopy,
};

export class World {
  readonly flowers: Flowers;
  readonly carpet: Carpet;
  readonly canopy: Canopy;
  time = 0;
  private rng: Rng;
  private acc = 0;
  private push = [0, 0, 0];
  /** Momento en que empezó la visita. */
  private start = 0;

  constructor(public params: WorldParams, private tree: Tree) {
    this.rng = new Rng(params.seed);
    this.carpet = new Carpet(params.carpetCapacity);
    this.canopy = new Canopy(params.canopy, tree);
    this.flowers = new Flowers(params.capacity, params.flower, this.rng, this.carpet);
    this.time = this.pickStart();
    // El último tramo (freshTime) no se resume: lo simula en detalle el prewarm.
    const now = this.time + params.prewarm;
    this.lay(now - params.past, now - params.flower.freshTime);
    // El pasado se simula con un paso más grueso: nadie lo vio en detalle.
    const coarse = params.dt * 3;
    const steps = Math.round(params.prewarm / coarse);
    for (let i = 0; i < steps; i++) this.step(coarse);
    this.start = this.time;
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
   * ese momento, y cada una se corre lo que ese viento la habría llevado
   * durante la caída y, si soplaba fuerte, rodando por el suelo. Las
   * proporciones salen de medir la simulación real, así que la alfombra con
   * que se entra tiene la misma forma que la que se va formando después.
   */
  private lay(from: number, to: number): void {
    const p = this.params;
    const f = p.flower;
    const canopy = this.canopy;
    const pos = canopy.pos;
    const rng = this.rng;
    const air = [0, 0, 0], low = [0, 0, 0];
    const bin = 5;
    for (let t0 = from; t0 < to; t0 += bin) {
      // 1.18: a veces se sueltan dos o tres juntas.
      const expected = this.rateAt(t0) * bin * 1.18;
      const n = Math.floor(expected) + (rng.next() < expected % 1 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const t = t0 + rng.next() * bin;
        // Cada flor del suelo dejó un hueco en la copa; los más viejos ya volvieron a florecer.
        const from = this.release(t);
        if (from < 0) continue;
        const tx = pos[from * 3], ty = pos[from * 3 + 1], tz = pos[from * 3 + 2];
        // En el aire: acompaña al viento a medias durante los segundos que tarda en caer.
        windAt(p.wind, tx, ty * 0.6, tz, t, air);
        const fall = (ty / 1.75) * rng.range(0.85, 1.2);
        const carry = 0.8 * fall * rng.range(0.7, 1.35);
        let x = tx + air[0] * carry + rng.gauss() * 0.3;
        let z = tz + air[2] * carry + rng.gauss() * 0.3;
        // En el suelo: si al caer soplaba fuerte, rodó un trecho más.
        windAt(p.wind, x, 0.02, z, t + fall, low);
        const push = Math.hypot(low[0], low[2]) - f.dragThreshold;
        if (push > 0) {
          const roll = rng.next() * rng.next() * 9;
          x += low[0] * roll;
          z += low[2] * roll;
        }
        const size = f.size * (1 + f.sizeJitter * (rng.next() * 2 - 1));
        // Acostada hacia cualquier lado, con la boca algo levantada.
        const az = rng.next() * Math.PI * 2;
        const tilt = REST_TILT * (0.6 + 0.8 * rng.next());
        const ax = Math.cos(tilt) * Math.cos(az), ay = Math.sin(tilt), azz = Math.cos(tilt) * Math.sin(az);
        // Rotación que lleva el eje (0,1,0) a (ax, ay, azz).
        const w = 1 + ay;
        const l = 1 / Math.hypot(azz, -ax, w);
        this.carpet.put(x, surfaceAt(x, Infinity, z) + f.restHeight * (size / f.size), z, azz * l, 0, -ax * l, w * l, size, rng.next(), t);
      }
    }
  }

  /**
   * Elige de dónde se suelta una flor y la saca de la copa. Se sueltan donde
   * el viento sacude más: el frente de una ráfaga deja una estela a su paso, y
   * las ramitas de afuera y las más finas pierden muchas más que las de
   * adentro. Con el tiempo unas quedan casi peladas al lado de otras llenas.
   * Devuelve la flor, o -1 si no encontró ninguna abierta.
   */
  private release(t: number): number {
    const canopy = this.canopy;
    const nodes = this.tree.pos;
    const wind = this.params.wind;
    for (let attempt = 0; attempt < 3; attempt++) {
      let anchor = 0, best = -1;
      for (let k = 0; k < 6; k++) {
        const a = Math.floor(this.rng.next() * canopy.anchors.length);
        const node = canopy.anchors[a] * 3;
        const score = (0.08 + gustAt(wind, nodes[node], nodes[node + 2], t)) * canopy.exposure[a] * this.rng.next();
        if (score > best) {
          best = score;
          anchor = a;
        }
      }
      const i = canopy.take(anchor, this.rng, t);
      if (i >= 0) return i;
    }
    return -1;
  }

  /** Flores por segundo que se desprenden en el instante t. */
  rateAt(t: number): number {
    const p = this.params;
    const gust = gustAt(p.wind, 0, 0, t);
    const mood = 0.5 + 0.5 * Math.sin(0.021 * t + 1.1) * Math.sin(0.0083 * t);
    return p.dropRate * (0.6 + 1.2 * mood * mood) * (1 + p.gustBoost * gust);
  }

  /**
   * El tiempo pasa siempre, se mire o no. Un navegador deja de avisar a una
   * pestaña oculta, así que al volver se recupera de una vez todo lo que pasó:
   * lo viejo se resume como el pasado con que se entra (flores que cayeron,
   * huecos en la copa, lo que se marchitó) y los últimos segundos se simulan
   * en detalle, para que al mirar de nuevo haya flores en el aire.
   */
  private catchUp(gap: number): void {
    const p = this.params;
    const detailed = Math.min(gap, 30);
    const end = this.time + gap - detailed;
    // Lo que cayó hace más de lo que dura una flor en el suelo ya no está.
    this.lay(Math.max(this.time, end - p.flower.groundLife), end);
    this.time = end;
    const coarse = p.dt * 3;
    for (let i = Math.round(detailed / coarse); i > 0; i--) this.step(coarse);
  }

  /** Avanza el tiempo real transcurrido, en pasos fijos. */
  advance(elapsed: number): void {
    if (elapsed > 1) {
      this.catchUp(elapsed);
      return;
    }
    this.acc += elapsed;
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
    // Con el piso vacío el árbol empieza apurado y se va calmando solo.
    const rush = p.rush > 0 ? 1 + p.rush * Math.exp(-(t - this.start) / p.rushTime) : 1;
    let due = this.rateAt(t) * dt * rush;
    for (; due > 0; due -= 1) if (this.rng.next() < due) this.drop(t);
  }

  private drop(t: number): void {
    const p = this.params;
    // A veces se sueltan varias juntas desde el mismo racimo.
    const n = this.rng.next() < 0.12 ? 2 + Math.floor(this.rng.next() * 2) : 1;
    const canopy = this.canopy;
    let anchor = -1;
    for (let k = 0; k < n; k++) {
      // La flor que cae es una de las de la copa: deja su lugar vacío. Las que
      // se sueltan juntas salen del mismo racimo.
      const i = k && anchor >= 0 ? canopy.take(anchor, this.rng, t) : this.release(t);
      if (i < 0) continue;
      anchor = Math.floor(i / canopy.per);
      const x = canopy.pos[i * 3], y = canopy.pos[i * 3 + 1], z = canopy.pos[i * 3 + 2];
      // La rama que la suelta se estaba moviendo con el viento.
      windAt(p.wind, x, y, z, t, this.push);
      this.flowers.spawn(x, y, z, t, this.push[0] * 0.35, this.push[2] * 0.35);
    }
  }
}
