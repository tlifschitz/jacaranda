import * as THREE from 'three';

/**
 * Corola del jacarandá: tubo angosto en la base, vientre ensanchado, boca
 * abierta con cinco lóbulos desiguales (dos arriba, tres abajo) y un tubo
 * levemente curvo. Largo unitario; el eje va de la base (y<0) a la boca (y>0).
 */
const PROFILE: [number, number][] = [
  [0.0, 0.035],
  [0.15, 0.04],
  [0.24, 0.06],
  [0.33, 0.12],
  [0.45, 0.155],
  [0.6, 0.17],
  [0.75, 0.18],
  [0.84, 0.2],
  [0.92, 0.26],
  [1.0, 0.34],
];
const FLARE_START = 0.75;
const LOBES = 5;
const FULL_SEGMENTS = LOBES * 5;
const ORIGIN = 0.45;

/**
 * detail 1 es la corola completa. Con menos, se saltean anillos y gajos: la
 * misma forma con menos triángulos, para flores que se ven a unos metros.
 */
export function createFlowerGeometry(detail = 1): THREE.BufferGeometry {
  const profile = detail >= 1 ? PROFILE : PROFILE.filter((_, j) => j % 2 === 0 || j === PROFILE.length - 1);
  const SEGMENTS = detail >= 1 ? FULL_SEGMENTS : LOBES * 3;
  const rings = profile.length;
  const positions = new Float32Array(rings * SEGMENTS * 3);
  const along = new Float32Array(rings * SEGMENTS);
  const index: number[] = [];

  for (let j = 0; j < rings; j++) {
    const [t, radius] = profile[j];
    const flare = Math.max(0, (t - FLARE_START) / (1 - FLARE_START));
    for (let i = 0; i < SEGMENTS; i++) {
      const th = (i / SEGMENTS) * Math.PI * 2;
      // Lóbulos redondeados separados por escotes angostos: 1 en el centro, 0 en el escote.
      const lobe = Math.sqrt(Math.abs(Math.cos(LOBES * 0.5 * th)));
      let r = radius * (1 - flare * 0.2 * (1 - lobe));
      // Labio inferior más grande que el superior.
      r *= 1 + flare * 0.12 * Math.cos(th);
      // La boca se abre hacia afuera más de lo que avanza.
      const y = t < FLARE_START ? t : FLARE_START + (t - FLARE_START) * 0.6;
      // Curvatura del tubo.
      const bend = 0.1 * t * t;
      const k = (j * SEGMENTS + i) * 3;
      positions[k] = r * Math.cos(th) + bend;
      positions[k + 1] = y - ORIGIN;
      positions[k + 2] = r * Math.sin(th);
      along[j * SEGMENTS + i] = t;
    }
  }
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a = j * SEGMENTS + i;
      const b = j * SEGMENTS + ((i + 1) % SEGMENTS);
      const c = a + SEGMENTS;
      const d = b + SEGMENTS;
      index.push(a, c, b, b, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Versión mínima de la corola para los miles de flores de la copa, que se ven de lejos. */
export function createCanopyFlowerGeometry(): THREE.BufferGeometry {
  const profile: [number, number][] = [[0, 0.04], [0.55, 0.17], [1, 0.34]];
  const segments = 5;
  const positions: number[] = [], along: number[] = [], index: number[] = [];
  for (let j = 0; j < profile.length; j++) {
    const [t, r] = profile[j];
    for (let i = 0; i < segments; i++) {
      const th = (i / segments) * Math.PI * 2;
      positions.push(r * Math.cos(th), (t < 0.8 ? t : 0.8 + (t - 0.8) * 0.6) - ORIGIN, r * Math.sin(th));
      along.push(t);
    }
  }
  for (let j = 0; j < profile.length - 1; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * segments + i, b = j * segments + ((i + 1) % segments);
      index.push(a, a + segments, b, b, a + segments, b + segments);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
