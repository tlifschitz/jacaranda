import { Rng } from './rng';
import type { Tree } from './tree';

export interface CanopyParams {
  /** Cantidad aproximada de corolas en las panículas que rematan cada ramita. */
  flowers: number;
  /**
   * Racimos extra por ramita, a lo largo de ella: dan la masa violeta que de
   * lejos tiene un jacarandá en flor. Sus flores caen como las demás.
   */
  sidePanicles: number;
  /** Corolas en cada racimo extra. */
  sideFlowers: number;
  sideLength: number;
  /** Radio en la base del racimo extra; se afina hacia la punta. */
  sideWidth: number;
  /** Algo más grandes que las reales: de lejos, pocas flores grandes leen como muchas chicas. */
  flowerSize: number;
  /** Ramas de hasta este radio (m) llevan racimos. */
  floweringRadius: number;
  panicleLength: number;
  panicleWidth: number;
  /** Segundos que el lugar de una flor caída queda vacío antes de que asome otro pimpollo. */
  regrowDelay: number;
  /** Segundos que tarda ese pimpollo en abrirse del todo. */
  regrowTime: number;
}

export const defaultCanopy: CanopyParams = {
  flowers: 28000,
  flowerSize: 0.058,
  floweringRadius: 0.016,
  panicleLength: 0.36,
  panicleWidth: 0.15,
  sidePanicles: 4,
  sideFlowers: 15,
  sideLength: 0.32,
  sideWidth: 0.075,
  // Lento a propósito: a lo largo de una visita larga la copa se va raleando,
  // pero el árbol sigue abriendo flores y no llega a pelarse.
  regrowDelay: 10800,
  regrowTime: 3600,
};

const NEVER = -1e6;

/** Puntos con que se describe el eje curvo de cada racimo. */
export const AXIS_POINTS = 5;

/**
 * Las flores que todavía están en el árbol. Cada flor que cae sale de acá: deja
 * su lugar vacío en el racimo y, bastante después, un pimpollo nuevo lo ocupa.
 * El árbol sigue floreciendo, así que nunca se pela, pero los racimos que más
 * sacude el viento se ven raleados.
 */
export class Canopy {
  /** Nodos del árbol que llevan racimo. */
  readonly anchors: number[] = [];
  /** Flores por racimo: las de un mismo racimo son contiguas. */
  readonly per: number;
  readonly count: number;
  readonly pos: Float32Array;
  readonly quat: Float32Array;
  /** Punto del eje del racimo del que cuelga cada flor. */
  readonly stem: Float32Array;
  /** Ejes de los racimos: AXIS_POINTS puntos por eje, de donde nace a la punta, y a qué ramita pertenece. */
  readonly axes: number[] = [];
  readonly axisAnchor: number[] = [];
  /** Hacia dónde mira cada flor respecto del eje de su racimo. */
  readonly side: Float32Array;
  readonly size: Float32Array;
  readonly seed: Float32Array;
  /**
   * Cuán expuesta al viento está cada ramita, de 0 a 1: las de afuera de la
   * copa y las más finas, que son las que más se mueven, pierden más flores.
   */
  readonly exposure: Float32Array;
  /** Instante en que cayó la flor que ocupaba cada lugar. */
  readonly shed: Float32Array;
  /** Lugares que cambiaron desde la última lectura: el renderer los vuelve a leer y vacía la lista. */
  readonly changed: number[] = [];

  constructor(readonly params: CanopyParams, tree: Tree) {
    const c = params;
    const rng = new Rng(tree.count);
    for (let i = 1; i < tree.count; i++) {
      if (tree.radius[i] <= c.floweringRadius && tree.pos[i * 3 + 1] > 2.6) this.anchors.push(i);
    }
    // Exposición: mezcla de qué tan lejos del centro de la copa está la ramita y cuánto se mece.
    const count = this.anchors.length;
    let cx = 0, cy = 0, cz = 0, maxFlex = 1e-6;
    for (const a of this.anchors) {
      cx += tree.pos[a * 3] / count; cy += tree.pos[a * 3 + 1] / count; cz += tree.pos[a * 3 + 2] / count;
      maxFlex = Math.max(maxFlex, tree.flex[a]);
    }
    const reach = this.anchors.map((a) => Math.hypot(tree.pos[a * 3] - cx, tree.pos[a * 3 + 1] - cy, tree.pos[a * 3 + 2] - cz));
    const maxReach = Math.max(...reach);
    this.exposure = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const e = 0.5 * (reach[i] / maxReach) + 0.5 * (tree.flex[this.anchors[i]] / maxFlex);
      this.exposure[i] = 0.03 + 0.97 * e * e * e;
    }

    const top = Math.max(15, Math.min(70, Math.round(c.flowers / this.anchors.length)));
    const per = (this.per = top + c.sidePanicles * c.sideFlowers);
    const extra = new Rng(tree.count + 31);
    const n = (this.count = per * this.anchors.length);
    this.pos = new Float32Array(n * 3);
    this.quat = new Float32Array(n * 4);
    this.side = new Float32Array(n * 3);
    this.stem = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.seed = new Float32Array(n);
    this.shed = new Float32Array(n).fill(NEVER);

    for (let index = 0; index < this.anchors.length; index++) {
      const tip = this.anchors[index];
      let k = index * per;
      const tx = tree.pos[tip * 3], ty = tree.pos[tip * 3 + 1], tz = tree.pos[tip * 3 + 2];
      // La panícula sigue la rama y busca la luz.
      let ax = tree.tangent[tip * 3], ay = tree.tangent[tip * 3 + 1] + 0.7, az = tree.tangent[tip * 3 + 2];
      let l = 1 / Math.hypot(ax, ay, az);
      ax *= l; ay *= l; az *= l;
      // Dos direcciones perpendiculares al eje.
      let e1x: number, e1y: number, e1z: number;
      if (Math.abs(ay) > 0.9) { e1x = 0; e1y = az; e1z = -ay; } else { e1x = -az; e1y = 0; e1z = ax; }
      l = 1 / Math.hypot(e1x, e1y, e1z);
      e1x *= l; e1y *= l; e1z *= l;
      const e2x = ay * e1z - az * e1y, e2y = az * e1x - ax * e1z, e2z = ax * e1y - ay * e1x;
      const length = c.panicleLength * rng.range(0.7, 1.3);
      const width = c.panicleWidth * rng.range(0.8, 1.25);
      // El eje no es recto: se vence por el peso y se tuerce un poco hacia algún lado.
      const b1 = rng.gauss() * 0.16 * length, b2 = rng.gauss() * 0.16 * length, droop = rng.range(0.1, 0.3) * length;
      const cxb = e1x * b1 + e2x * b2, cyb = e1y * b1 + e2y * b2 - droop, czb = e1z * b1 + e2z * b2;
      for (let m = 0; m < AXIS_POINTS; m++) {
        const u = m / (AXIS_POINTS - 1), d = u * length, w = u * u;
        this.axes.push(tx + ax * d + cxb * w, ty + ay * d + cyb * w, tz + az * d + czb * w);
      }
      this.axisAnchor.push(index);
      for (let j = 0; j < top; j++, k++) {
        const s = rng.next();
        const a = rng.next() * Math.PI * 2;
        // Más ancha en la base, afinada hacia la punta.
        const r = width * (1 - 0.65 * s) * Math.sqrt(rng.next());
        const cs = Math.cos(a), sn = Math.sin(a);
        const sx = e1x * cs + e2x * sn, sy = e1y * cs + e2y * sn, sz = e1z * cs + e2z * sn;
        const qx = tx + ax * s * length + cxb * s * s, qy = ty + ay * s * length + cyb * s * s, qz = tz + az * s * length + czb * s * s;
        this.pos[k * 3] = qx + sx * r;
        this.pos[k * 3 + 1] = qy + sy * r;
        this.pos[k * 3 + 2] = qz + sz * r;
        this.stem[k * 3] = qx; this.stem[k * 3 + 1] = qy; this.stem[k * 3 + 2] = qz;
        this.side[k * 3] = sx; this.side[k * 3 + 1] = sy; this.side[k * 3 + 2] = sz;
        // Cada corola mira hacia afuera del racimo y algo hacia abajo.
        let dx = sx + ax * 0.35 + rng.gauss() * 0.3;
        let dy = sy + ay * 0.35 - 0.45 + rng.gauss() * 0.3;
        let dz = sz + az * 0.35 + rng.gauss() * 0.3;
        l = 1 / Math.hypot(dx, dy, dz);
        dx *= l; dy *= l; dz *= l;
        // Rotación que lleva el eje (0,1,0) a esa dirección.
        const w = Math.max(1 + dy, 1e-4);
        l = 1 / Math.hypot(dz, dx, w);
        this.quat[k * 4] = dz * l; this.quat[k * 4 + 1] = 0; this.quat[k * 4 + 2] = -dx * l; this.quat[k * 4 + 3] = w * l;
        this.size[k] = c.flowerSize * rng.range(0.8, 1.2);
        this.seed[k] = rng.next();
      }

      // Racimos extra: nacen sobre la ramita, entre este nudo y el anterior, y
      // sus corolas se aprietan contra un eje. Cuelgan de la rama, no flotan.
      const parent = tree.parent[tip] * 3;
      const px = tree.pos[parent], py = tree.pos[parent + 1], pz = tree.pos[parent + 2];
      for (let p = 0; p < c.sidePanicles; p++) {
        const f = extra.range(0.25, 1);
        const bx = px + (tx - px) * f, by = py + (ty - py) * f, bz = pz + (tz - pz) * f;
        // Sale hacia un costado, con algo de la dirección de la rama y de la luz.
        let gx = extra.gauss(), gy = extra.gauss() * 0.6 + 0.35, gz = extra.gauss();
        l = 1 / Math.hypot(gx, gy, gz);
        gx = gx * l + 0.5 * tree.tangent[tip * 3]; gy = gy * l + 0.5 * tree.tangent[tip * 3 + 1]; gz = gz * l + 0.5 * tree.tangent[tip * 3 + 2];
        l = 1 / Math.hypot(gx, gy, gz);
        gx *= l; gy *= l; gz *= l;
        let ux: number, uy: number, uz: number;
        if (Math.abs(gy) > 0.9) { ux = 0; uy = gz; uz = -gy; } else { ux = -gz; uy = 0; uz = gx; }
        l = 1 / Math.hypot(ux, uy, uz);
        ux *= l; uy *= l; uz *= l;
        const vx = gy * uz - gz * uy, vy = gz * ux - gx * uz, vz = gx * uy - gy * ux;
        const len = c.sideLength * extra.range(0.7, 1.3);
        const b1 = extra.gauss() * 0.16 * len, b2 = extra.gauss() * 0.16 * len, droop = extra.range(0.1, 0.3) * len;
        const cxb = ux * b1 + vx * b2, cyb = uy * b1 + vy * b2 - droop, czb = uz * b1 + vz * b2;
        for (let m = 0; m < AXIS_POINTS; m++) {
          const t = m / (AXIS_POINTS - 1), d = t * len, w = t * t;
          this.axes.push(bx + gx * d + cxb * w, by + gy * d + cyb * w, bz + gz * d + czb * w);
        }
        this.axisAnchor.push(index);
        for (let j = 0; j < c.sideFlowers; j++, k++) {
          const s = extra.next();
          const a = extra.next() * Math.PI * 2;
          const r = c.sideWidth * (1 - 0.6 * s) * (0.35 + 0.65 * Math.sqrt(extra.next()));
          const cs = Math.cos(a), sn = Math.sin(a);
          const sx = ux * cs + vx * sn, sy = uy * cs + vy * sn, sz = uz * cs + vz * sn;
          const qx = bx + gx * s * len + cxb * s * s, qy = by + gy * s * len + cyb * s * s, qz = bz + gz * s * len + czb * s * s;
          this.pos[k * 3] = qx + sx * r;
          this.pos[k * 3 + 1] = qy + sy * r;
          this.pos[k * 3 + 2] = qz + sz * r;
          this.stem[k * 3] = qx; this.stem[k * 3 + 1] = qy; this.stem[k * 3 + 2] = qz;
          this.side[k * 3] = sx; this.side[k * 3 + 1] = sy; this.side[k * 3 + 2] = sz;
          let dx = sx + gx * 0.35 + extra.gauss() * 0.3;
          let dy = sy + gy * 0.35 - 0.45 + extra.gauss() * 0.3;
          let dz = sz + gz * 0.35 + extra.gauss() * 0.3;
          l = 1 / Math.hypot(dx, dy, dz);
          dx *= l; dy *= l; dz *= l;
          const w = Math.max(1 + dy, 1e-4);
          l = 1 / Math.hypot(dz, dx, w);
          this.quat[k * 4] = dz * l; this.quat[k * 4 + 1] = 0; this.quat[k * 4 + 2] = -dx * l; this.quat[k * 4 + 3] = w * l;
          this.size[k] = c.flowerSize * extra.range(0.8, 1.2);
          this.seed[k] = extra.next();
        }
      }
    }
  }

  /**
   * Suelta una flor del racimo dado y devuelve cuál, o -1 si en lo que se
   * probó no quedaba ninguna abierta: un racimo castigado da menos flores.
   */
  take(anchor: number, rng: Rng, t: number): number {
    const grown = this.params.regrowDelay + this.params.regrowTime;
    for (let k = 0; k < 6; k++) {
      const i = anchor * this.per + Math.floor(rng.next() * this.per);
      if (t - this.shed[i] < grown) continue;
      this.shed[i] = t;
      this.changed.push(i);
      return i;
    }
    return -1;
  }
}
