import { Rng } from './rng';

/**
 * El jacarandá, generado por colonización del espacio.
 *
 * Se dibuja la silueta de la copa como un conjunto de lóbulos y se la llena
 * de puntos de atracción. Las ramas crecen de a segmentos hacia los puntos
 * que tienen cerca y los consumen al alcanzarlos. La ramificación no se
 * diseña: sale de la competencia por el espacio, y por eso es irregular.
 *
 * El grosor sigue la regla de Leonardo (el área de una rama es la suma de las
 * áreas de sus hijas). El tronco se inclina y se abre en varios brazos desde
 * abajo, como los del parque.
 *
 * Es solo datos: lo usan la simulación (de dónde se sueltan las flores) y el
 * renderer (qué se dibuja). La semilla es fija: es siempre el mismo árbol.
 */
export interface TreeParams {
  seed: number;
  /** Largo de cada segmento de rama, m. */
  segment: number;
  /** Hasta qué distancia un punto atrae a una rama, m. */
  influence: number;
  /** A qué distancia una rama da por alcanzado un punto, m. */
  reach: number;
  points: number;
  tipRadius: number;
  /** Inclinación del tronco, rad. */
  lean: number;
  /** Forma general, para que otros árboles no salgan parecidos al protagonista. */
  /** Largo del tronco antes de abrirse, en segmentos. */
  trunk?: number;
  /** En cuántos brazos se abre. */
  arms?: number;
  /** Ancho de la copa respecto del protagonista. */
  spread?: number;
  /** Alto de la copa respecto del protagonista. */
  rise?: number;
}

export const defaultTree: TreeParams = {
  seed: 6201,
  segment: 0.28,
  influence: 2.6,
  reach: 0.4,
  points: 1800,
  tipRadius: 0.011,
  lean: 0.2,
};

export interface Tree {
  count: number;
  /** xyz por nodo. */
  pos: Float32Array;
  parent: Int32Array;
  radius: Float32Array;
  /** Dirección de la rama en cada nodo. */
  tangent: Float32Array;
  /** 0 en el tronco, cerca de 1 en las puntas: cuánto la mueve el viento. */
  flex: Float32Array;
  /** Nodos terminales: de cada uno cuelga un racimo de flores. */
  tips: Int32Array;
}

export function growTree(p: TreeParams = defaultTree): Tree {
  const rng = new Rng(p.seed);
  const D = p.segment;
  const px: number[] = [], py: number[] = [], pz: number[] = [], par: number[] = [];
  const kids: number[][] = [];
  const add = (x: number, y: number, z: number, parent: number): number => {
    px.push(x); py.push(y); pz.push(z); par.push(parent);
    kids.push([]);
    const i = px.length - 1;
    if (parent >= 0) kids[parent].push(i);
    return i;
  };

  // Tronco inclinado y corto.
  const leanAz = rng.range(0, Math.PI * 2);
  const tx = Math.sin(p.lean) * Math.cos(leanAz), ty = Math.cos(p.lean), tz = Math.sin(p.lean) * Math.sin(leanAz);
  let cur = add(0, 0, 0, -1);
  const trunk = p.trunk ?? 5, arms = p.arms ?? 3, spread = p.spread ?? 1, rise = p.rise ?? 1;
  // Un tronco más largo levanta toda la copa.
  const lift = (trunk - 5) * D;
  for (let k = 0; k < trunk; k++) cur = add(px[cur] + tx * D, py[cur] + ty * D, pz[cur] + tz * D, cur);

  // Se abre en tres brazos desde abajo.
  const az0 = rng.range(0, Math.PI * 2);
  for (let k = 0; k < arms; k++) {
    const az = az0 + (k * Math.PI * 2) / arms + rng.range(-0.45, 0.45);
    const el = rng.range(0.7, 1.05);
    let dx = Math.cos(el) * Math.cos(az), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(az);
    let c = cur;
    const len = 5 + Math.floor(rng.next() * 3);
    for (let j = 0; j < len; j++) {
      dx += rng.gauss() * 0.06; dz += rng.gauss() * 0.06; dy += 0.02;
      const n = 1 / Math.hypot(dx, dy, dz);
      dx *= n; dy *= n; dz *= n;
      c = add(px[c] + dx * D, py[c] + dy * D, pz[c] + dz * D, c);
    }
  }
  const fixed = px.length;

  // Silueta de la copa: lóbulos desiguales alrededor del eje y uno arriba.
  const lobes: number[][] = [];
  const nLobes = 6;
  for (let k = 0; k < nLobes; k++) {
    const az = (k / nLobes) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const dist = rng.range(1.7, 3.3) * spread;
    lobes.push([Math.cos(az) * dist, lift + 2.9 + (rng.range(4.5, 5.9) - 2.9) * rise, Math.sin(az) * dist, rng.range(2.0, 2.9) * spread, rng.range(1.3, 1.9) * rise]);
  }
  lobes.push([tx * 3, lift + 2.9 + 3.4 * rise, tz * 3, 2.6 * spread, 1.5 * rise]);

  const P = p.points;
  const ax = new Float32Array(P), ay = new Float32Array(P), az = new Float32Array(P);
  for (let i = 0; i < P; i++) {
    for (;;) {
      const l = lobes[Math.floor(rng.next() * lobes.length)];
      let x = rng.gauss(), y = rng.gauss(), z = rng.gauss();
      const n = 1 / (Math.hypot(x, y, z) || 1);
      // Más puntos hacia la superficie: la copa florece por fuera.
      const f = 0.45 + 0.55 * Math.sqrt(rng.next());
      x = l[0] + x * n * l[3] * f; y = l[1] + y * n * l[4] * f; z = l[2] + z * n * l[3] * f;
      if (y < 2.9 + lift) continue;
      ax[i] = x; ay[i] = y; az[i] = z;
      break;
    }
  }

  // Colonización.
  const alive = new Uint8Array(P).fill(1);
  const nearest = new Int32Array(P).fill(-1);
  const nearD = new Float32Array(P).fill(Infinity);
  const infl2 = p.influence * p.influence, reach2 = p.reach * p.reach;
  let tested = 0;
  for (let iter = 0; iter < 400 && px.length < 9000; iter++) {
    const n = px.length;
    for (let i = 0; i < P; i++) {
      if (!alive[i]) continue;
      for (let j = tested; j < n; j++) {
        const dx = ax[i] - px[j], dy = ay[i] - py[j], dz = az[i] - pz[j];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < nearD[i]) { nearD[i] = d2; nearest[i] = j; }
      }
    }
    tested = n;
    const acc = new Float32Array(n * 3);
    const cnt = new Uint16Array(n);
    for (let i = 0; i < P; i++) {
      if (!alive[i]) continue;
      if (nearD[i] < reach2) { alive[i] = 0; continue; }
      if (nearD[i] > infl2) continue;
      const j = nearest[i];
      const d = 1 / Math.sqrt(nearD[i]);
      acc[j * 3] += (ax[i] - px[j]) * d;
      acc[j * 3 + 1] += (ay[i] - py[j]) * d;
      acc[j * 3 + 2] += (az[i] - pz[j]) * d;
      cnt[j]++;
    }
    let grew = false;
    for (let j = 0; j < n; j++) {
      if (!cnt[j]) continue;
      let dx = acc[j * 3] + rng.gauss() * 0.12;
      let dy = acc[j * 3 + 1] + rng.gauss() * 0.12;
      let dz = acc[j * 3 + 2] + rng.gauss() * 0.12;
      const l = Math.hypot(dx, dy, dz);
      if (l < 1e-4) continue;
      dx /= l; dy /= l; dz /= l;
      const nx = px[j] + dx * D, ny = py[j] + dy * D, nz = pz[j] + dz * D;
      // No repetir un brote que ya salió de este nodo en la misma dirección.
      let dup = false;
      for (const c of kids[j]) {
        if (Math.hypot(px[c] - nx, py[c] - ny, pz[c] - nz) < 0.6 * D) { dup = true; break; }
      }
      if (dup) continue;
      add(nx, ny, nz, j);
      grew = true;
    }
    if (!grew) break;
  }

  // Suavizado: saca el zigzag del crecimiento sin perder la irregularidad.
  const N = px.length;
  for (let pass = 0; pass < 2; pass++) {
    const sx = px.slice(), sy = py.slice(), sz = pz.slice();
    for (let i = fixed; i < N; i++) {
      if (!kids[i].length) continue;
      let cx = 0, cy = 0, cz = 0;
      for (const c of kids[i]) { cx += sx[c]; cy += sy[c]; cz += sz[c]; }
      const k = 0.25 / kids[i].length, q = par[i];
      px[i] = 0.5 * sx[i] + 0.25 * sx[q] + k * cx;
      py[i] = 0.5 * sy[i] + 0.25 * sy[q] + k * cy;
      pz[i] = 0.5 * sz[i] + 0.25 * sz[q] + k * cz;
    }
  }

  // Grosor: regla de Leonardo, de las puntas hacia el tronco.
  const radius = new Float32Array(N);
  const area = new Float32Array(N);
  for (let i = N - 1; i >= 0; i--) {
    if (!kids[i].length) area[i] = p.tipRadius * p.tipRadius;
    radius[i] = Math.sqrt(area[i]);
    if (par[i] >= 0) area[par[i]] += area[i];
  }
  // El pie del tronco se ensancha.
  for (let i = 0; i < 4; i++) radius[i] *= 1 + 0.35 * (1 - i / 4);

  const pos = new Float32Array(N * 3);
  const tangent = new Float32Array(N * 3);
  const flex = new Float32Array(N);
  const tips: number[] = [];
  for (let i = 0; i < N; i++) {
    pos[i * 3] = px[i]; pos[i * 3 + 1] = py[i]; pos[i * 3 + 2] = pz[i];
    const q = par[i];
    let dx = 0, dy = 1, dz = 0;
    if (q >= 0) {
      dx = px[i] - px[q]; dy = py[i] - py[q]; dz = pz[i] - pz[q];
      const l = Math.hypot(dx, dy, dz) || 1;
      // Las ramas finas ceden más: la flexibilidad se acumula hacia las puntas.
      const thin = p.tipRadius / radius[i];
      flex[i] = flex[q] + l * thin * thin;
      dx /= l; dy /= l; dz /= l;
    }
    // La rama sigue hacia su hija más gruesa.
    let main = -1;
    for (const c of kids[i]) if (main < 0 || radius[c] > radius[main]) main = c;
    if (main >= 0) {
      let ex = px[main] - px[i], ey = py[main] - py[i], ez = pz[main] - pz[i];
      const l = Math.hypot(ex, ey, ez) || 1;
      dx += ex / l; dy += ey / l; dz += ez / l;
    } else if (q >= 0) {
      tips.push(i);
    }
    const l = Math.hypot(dx, dy, dz) || 1;
    tangent[i * 3] = dx / l; tangent[i * 3 + 1] = dy / l; tangent[i * 3 + 2] = dz / l;
  }
  for (let i = 0; i < N; i++) flex[i] = 1 - Math.exp(-1.3 * flex[i]);

  return { count: N, pos, parent: Int32Array.from(par), radius, tangent, flex, tips: Int32Array.from(tips) };
}
