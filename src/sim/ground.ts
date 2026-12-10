/**
 * El suelo como lo siente una flor.
 *
 * Aspereza en [0, 1]: 0 es tierra lisa, 1 es una mata de pasto tupida. Las
 * flores se frenan y se juntan donde el suelo es áspero, y el viento las
 * barre de donde es liso. El shader del suelo evalúa esta misma expresión
 * para pintar el pasto, así que los manchones violetas coinciden con lo que
 * se ve. Si se cambia acá, se cambia allá.
 */
/**
 * El sendero de piedritas: 1 en el medio, 0 afuera. Sale de los pies de quien
 * mira, pasa junto al tronco por su derecha y se va hacia el horizonte
 * serpenteando: apenas cerca, con una curva amplia más allá del árbol, y al
 * final dobla a la derecha para rodear la laguna.
 * También lo evalúa el shader del suelo, con la misma expresión.
 */
export function pathAt(x: number, z: number): number {
  const far = Math.max(0, -z - 30);
  const center = pathCenter(z);
  // Donde dobla, el ancho se mide a través del sendero y no de costado.
  const turn = 0.09 * far;
  const d = Math.abs(x - center) / Math.sqrt(1 + turn * turn);
  return Math.min(1, Math.max(0, (1 - d) / 0.2));
}

/** Por dónde pasa el eje del sendero (x) a una distancia z. */
export function pathCenter(z: number): number {
  // Lejos dobla a la derecha, cada vez más, para rodear la laguna en vez de morir en ella.
  const far = Math.max(0, -z - 30);
  return 1.95 + 0.5 * Math.sin(0.16 * z - 0.4) - 2.6 * Math.sin(0.04 * Math.min(z, 0)) + 0.045 * far * far;
}

/** Entre las piedritas una flor se traba, aunque menos que en el pasto. */
const GRAVEL_ROUGHNESS = 0.4;

/** Azar fijo por celda de una grilla. Con enteros, para que el shader dé exactamente lo mismo. */
function cell(x: number, z: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 8) / 16777216;
}

/** Ruido suave en [0, 1], sin dirección ni período: lo que le faltaba a los manchones. */
export function noiseAt(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = cell(ix, iz), b = cell(ix + 1, iz), c = cell(ix, iz + 1), d = cell(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fz;
}

export function roughnessAt(x: number, z: number): number {
  // Se deforma el plano antes de mirar el ruido: las manchas salen torcidas, no redondas.
  const wx = x + 1.6 * (noiseAt(0.31 * x + 11.3, 0.31 * z + 4.7) - 0.5);
  const wz = z + 1.6 * (noiseAt(0.31 * x + 37.1, 0.31 * z + 23.9) - 0.5);
  // Dos tamaños de mancha mezclados.
  const v = 0.62 * noiseAt(0.5 * wx, 0.5 * wz) + 0.38 * noiseAt(1.4 * wx + 7.7, 1.4 * wz + 3.1);
  // Zonas grandes: en unas la tierra asoma seguido, en otras casi no hay.
  const zone = Math.min(1, Math.max(0, (noiseAt(0.11 * x + 5.2, 0.11 * z + 9.4) - 0.3) / 0.4));
  const bare = 0.2 + 0.32 * zone * zone * (3 - 2 * zone);
  const grass = Math.min(1, Math.max(0, (v - bare) * 3.2 + 0.25));
  const path = pathAt(x, z);
  return grass + (GRAVEL_ROUGHNESS - grass) * path;
}

/** Lomas anchas y, encima, ondulaciones más chicas. En metros. */
function relief(x: number, z: number): number {
  return 0.65 * (noiseAt(0.07 * x + 3.3, 0.07 * z + 8.1) - 0.5) + 0.2 * (noiseAt(0.21 * x + 19.7, 0.21 * z + 2.9) - 0.5);
}
/** El pie del tronco queda en y = 0: el árbol no se mueve, el terreno se acomoda. */
const RELIEF_AT_TRUNK = relief(0, 0);

/**
 * Altura del terreno. Una sola función para todo lo que se apoya en el piso:
 * las flores, el pasto, el banco, quien mira. El shader usa la misma.
 */
export function heightAt(x: number, z: number): number {
  return relief(x, z) - RELIEF_AT_TRUNK;
}

/** Una tabla horizontal sobre la que una flor puede quedar apoyada: el asiento del banco. */
export interface Seat {
  /** Centro, en el plano del suelo. */
  x: number;
  z: number;
  /** Giro alrededor de la vertical, como el del banco. */
  heading: number;
  /** Largo y fondo de la tabla. */
  length: number;
  depth: number;
  /** Altura de su cara de arriba sobre el terreno. */
  height: number;
}

let seat: (Seat & { top: number; cos: number; sin: number }) | null = null;

/** Pone el asiento del banco en el mundo. Sin llamarla, solo existe el terreno. */
export function placeSeat(s: Seat | null): void {
  seat = s && { ...s, top: heightAt(s.x, s.z) + s.height, cos: Math.cos(s.heading), sin: Math.sin(s.heading) };
}

/**
 * Altura de lo que hay debajo de un punto: el asiento del banco si el punto
 * está encima de él, y si no el terreno. Lo que está por debajo del asiento
 * (una flor que rueda bajo el banco) sigue en el terreno.
 */
export function surfaceAt(x: number, y: number, z: number): number {
  if (seat && y > seat.top - 0.1) {
    const dx = x - seat.x, dz = z - seat.z;
    const along = dx * seat.cos - dz * seat.sin, across = dx * seat.sin + dz * seat.cos;
    if (Math.abs(along) < seat.length / 2 && Math.abs(across) < seat.depth / 2) return seat.top;
  }
  return heightAt(x, z);
}

/** Las mismas funciones para los shaders. Si se cambia arriba, se cambia acá. */
export const groundGlsl = /* glsl */ `
float groundCell(ivec2 i) {
  uint h = (uint(i.x) * 0x27d4eb2du) ^ (uint(i.y) * 0x165667b1u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h ^= h >> 15;
  return float(h >> 8) / 16777216.0;
}
float groundNoise(vec2 p) {
  vec2 fl = floor(p), f = p - fl;
  ivec2 i = ivec2(fl);
  f = f * f * (3.0 - 2.0 * f);
  float a = groundCell(i), b = groundCell(i + ivec2(1, 0)), c = groundCell(i + ivec2(0, 1)), d = groundCell(i + ivec2(1, 1));
  return a + (b - a) * f.x + (c - a + (a - b - c + d) * f.x) * f.y;
}
float groundHeight(vec2 p) {
  return 0.65 * (groundNoise(0.07 * p + vec2(3.3, 8.1)) - 0.5) + 0.2 * (groundNoise(0.21 * p + vec2(19.7, 2.9)) - 0.5) - (${RELIEF_AT_TRUNK.toFixed(7)});
}
float groundPath(vec2 p) {
  float far = max(0.0, -p.y - 30.0);
  float center = 1.95 + 0.5 * sin(0.16 * p.y - 0.4) - 2.6 * sin(0.04 * min(p.y, 0.0)) + 0.045 * far * far;
  float turn = 0.09 * far;
  return clamp((1.0 - abs(p.x - center) / sqrt(1.0 + turn * turn)) / 0.2, 0.0, 1.0);
}
// Aspereza sin el sendero, que el suelo pinta aparte.
float groundRoughness(vec2 p) {
  vec2 w = p + 1.6 * (vec2(groundNoise(0.31 * p + vec2(11.3, 4.7)), groundNoise(0.31 * p + vec2(37.1, 23.9))) - 0.5);
  float v = 0.62 * groundNoise(0.5 * w) + 0.38 * groundNoise(1.4 * w + vec2(7.7, 3.1));
  float zone = smoothstep(0.3, 0.7, groundNoise(0.11 * p + vec2(5.2, 9.4)));
  return clamp((v - (0.2 + 0.32 * zone)) * 3.2 + 0.25, 0.0, 1.0);
}
`;
