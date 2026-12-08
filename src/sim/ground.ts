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
 * El sendero que cruza el parque por detrás del árbol: 1 en el medio, 0 afuera.
 * También lo evalúa el shader del suelo, con la misma expresión.
 */
export function pathAt(x: number, z: number): number {
  const center = -8.5 + 1.8 * Math.sin(0.11 * x + 0.6) + 0.03 * x;
  const d = Math.abs(z - center);
  return Math.min(1, Math.max(0, (1.25 - d) / 0.3));
}

export function roughnessAt(x: number, z: number): number {
  const a = Math.sin(0.9 * x + 1.3 * z + 0.5) * Math.sin(1.1 * z - 0.7 * x);
  const b = Math.sin(2.3 * x - 1.9 * z + 2.1);
  const c = Math.sin(5.1 * x + 4.3 * z);
  const grass = Math.min(1, Math.max(0, 0.5 + 0.5 * (0.5 * a + 0.3 * b + 0.2 * c) * 1.4));
  // El sendero es liso: ahí las flores no se frenan.
  return grass * (1 - pathAt(x, z));
}
