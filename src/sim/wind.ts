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
  /** Brisa de base, m/s. */
  base: number;
  /** Amplitud de las ráfagas, m/s. */
  gust: number;
  /** Turbulencia local, m/s. */
  turbulence: number;
}

export const defaultWind: WindParams = {
  heading: 0.6,
  base: 0.25,
  gust: 1.1,
  turbulence: 0.35,
};

/**
 * Intensidad de ráfaga en [0, 1]: frentes anchos que viajan en la dirección
 * del viento. El producto de ondas lentas deja pausas largas y picos breves.
 */
export function gustAt(w: WindParams, x: number, z: number, t: number): number {
  const dx = Math.cos(w.heading);
  const dz = Math.sin(w.heading);
  const along = x * dx + z * dz;
  const across = -x * dz + z * dx;
  const a = Math.sin(0.11 * t - 0.09 * along + 0.04 * across);
  const b = Math.sin(0.047 * t - 0.05 * along - 0.06 * across + 1.7);
  const c = Math.sin(0.31 * t - 0.21 * along + 0.9);
  const g = 0.5 + 0.5 * (0.55 * a + 0.3 * b + 0.15 * c);
  return g * g * g;
}

export function windAt(
  w: WindParams,
  x: number,
  y: number,
  z: number,
  t: number,
  out: Float32Array | number[],
): void {
  const dx = Math.cos(w.heading);
  const dz = Math.sin(w.heading);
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
