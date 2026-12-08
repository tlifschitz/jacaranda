/**
 * Campo de viento único de la escena.
 *
 * Es una fórmula cerrada de (posición, tiempo), a propósito: ramas, flores en
 * el aire y flores en el suelo deben responder a la misma ráfaga, y el shader
 * de las ramas tendrá que evaluar exactamente esta misma expresión en GLSL.
 * Si se cambia acá, se cambia allá.
 *
 * Unidades: metros, segundos, m/s. Eje Y hacia arriba.
 */
export interface WindParams {
  /** Dirección media en el plano XZ (radianes). */
  heading: number;
  /** Cuánto se aparta la dirección de su media con el tiempo (radianes). */
  veer: number;
  /** Brisa de base, m/s. */
  base: number;
  /** Amplitud de las ráfagas, m/s. */
  gust: number;
  /** Turbulencia local, m/s. */
  turbulence: number;
}

export const defaultWind: WindParams = {
  heading: 0.6,
  veer: 0.55,
  base: 0.25,
  gust: 1.6,
  turbulence: 0.35,
};

/** Dirección del viento en el instante t: gira despacio, nunca se queda fija. */
export function headingAt(w: WindParams, t: number): number {
  return w.heading + w.veer * (0.65 * Math.sin(0.013 * t) + 0.35 * Math.sin(0.031 * t + 2.0));
}

/**
 * Ventarrón: de tanto en tanto, por unos segundos, el viento sopla en serio.
 * Es raro a propósito. Es lo que lleva flores lejos del árbol y desdibuja el
 * borde de la alfombra, y también uno de esos acontecimientos que no se esperan.
 */
export function squallAt(t: number): number {
  const q = Math.sin(0.0071 * t + 0.9) * Math.sin(0.0113 * t + 2.3);
  const u = Math.min(1, Math.max(0, (q - 0.82) / 0.16));
  return u * u * (3 - 2 * u);
}

/**
 * Intensidad de ráfaga: entre 0 y 1 en un día normal, hasta cerca de 2 en un ventarrón.
 *
 * Dos escalas: una envolvente lenta decide cuándo hay viento (pausas largas,
 * episodios breves), y dentro de cada episodio viajan frentes de unos 20 m
 * que cruzan la copa en pocos segundos. Por eso una ráfaga se ve llegar.
 */
export function gustAt(w: WindParams, x: number, z: number, t: number): number {
  const h = headingAt(w, t);
  const dx = Math.cos(h);
  const dz = Math.sin(h);
  const along = x * dx + z * dz;
  const across = -x * dz + z * dx;
  const a = Math.sin(0.11 * t - 0.03 * along);
  const b = Math.sin(0.047 * t - 0.02 * along + 1.7);
  const c = Math.sin(0.023 * t + 0.6);
  const e = 0.5 + 0.5 * (0.5 * a + 0.3 * b + 0.2 * c);
  const front =
    0.5 + 0.5 * Math.sin(0.9 * t - 0.3 * along + 0.8 * Math.sin(0.12 * across + 0.2 * t));
  const flutter = 0.5 + 0.5 * Math.sin(2.3 * t - 0.7 * along + 1.1 * across);
  return e * e * e * (0.45 + 0.4 * front + 0.15 * flutter) + squallAt(t) * (0.6 + 0.6 * front);
}

/**
 * Cota superior barata del viento a ras del suelo en toda la escena. Sirve
 * para no revisar flor por flor cuando está claro que nada se va a mover.
 */
export function groundWindBound(w: WindParams, t: number): number {
  const a = Math.sin(0.11 * t);
  const b = Math.sin(0.047 * t + 1.7);
  const c = Math.sin(0.023 * t + 0.6);
  // Margen por la variación espacial de la envolvente dentro de la escena.
  const e = Math.min(1, 0.5 + 0.5 * (0.5 * a + 0.3 * b + 0.2 * c) + 0.08);
  const g = e * e * e + 1.2 * squallAt(t);
  return 0.35 * (w.base + w.gust * g + w.turbulence * (0.3 + 0.7 * g));
}

export function windAt(
  w: WindParams,
  x: number,
  y: number,
  z: number,
  t: number,
  out: Float32Array | number[],
): void {
  const h = headingAt(w, t);
  const dx = Math.cos(h);
  const dz = Math.sin(h);
  const g = gustAt(w, x, z, t);
  // El viento es más débil cerca del suelo.
  const shear = 0.35 + 0.65 * Math.min(1, y / 4);
  const speed = (w.base + w.gust * g) * shear;

  // Remolinos locales: pocas ondas incoherentes entre sí, más fuertes en ráfaga.
  const k = w.turbulence * (0.3 + 0.7 * g) * shear;
  const tx = Math.sin(1.3 * x + 0.7 * z + 0.9 * t) + Math.sin(0.6 * y - 1.1 * z + 1.7 * t + 2.0);
  const ty = Math.sin(0.9 * x - 1.2 * y + 1.3 * t + 4.1) + Math.sin(1.4 * z + 0.5 * x - 0.8 * t);
  const tz = Math.sin(1.1 * z - 0.8 * x + 1.1 * t + 1.3) + Math.sin(0.7 * y + 1.5 * x - 1.9 * t + 0.4);

  out[0] = dx * speed + 0.5 * k * tx;
  out[1] = 0.25 * k * ty;
  out[2] = dz * speed + 0.5 * k * tz;
}
