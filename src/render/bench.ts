import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Art } from '../art/direction';
import { heightAt } from '../sim/ground';
import { Sun, depthFragment, sunlightGlsl } from './sun';

const vertex = /* glsl */ `
attribute vec3 color;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(modelMatrix) * normal;
  vColor = color;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragment = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uBounce;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
${sunlightGlsl}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 n = normalize(vNormal);
  // Pintura gastada: el color no es parejo a lo largo de cada listón.
  float wear = hash(floor(vWorld.xz * vec2(9.0, 31.0))) * 0.5 + hash(floor(vWorld.xy * 47.0)) * 0.5;
  vec3 albedo = vColor * (0.82 + 0.3 * wear);
  float direct = clamp(dot(n, uSunDir), 0.0, 1.0) * sunlight(vWorld + n * 0.02, 0.004, wear * 6.28);
  vec3 ambient = mix(uBounce, uSky, n.y * 0.5 + 0.5);
  gl_FragColor = vec4(albedo * (uSun * direct + ambient), 1.0);
  #include <colorspace_fragment>
}`;

/**
 * Banco de plaza porteño: listones angostos de madera barnizada que siguen
 * una sola curva, del borde del asiento que cae hacia adelante al respaldo
 * que se echa hacia atrás, sobre dos costados de hierro oscuro. No es un
 * modelo detallado; alcanza con que se lo reconozca.
 */
export function createBench(art: Art, sun: Sun, at?: { x: number; z: number; heading: number }): THREE.Mesh {
  const b = art.bench;
  const parts: THREE.BufferGeometry[] = [];
  // Una pieza recta: ancho (a lo largo del banco), espesor y fondo, girada
  // alrededor del largo del banco y puesta en su lugar.
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, tilt = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (tilt) g.rotateX(tilt);
    g.translate(x, y, z);
    const c = new THREE.Color(hex);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  // Una curva de perfil: pares (adelante, altura), vistos desde el costado.
  const profile = (points: [number, number][]) =>
    new THREE.CatmullRomCurve3(points.map(([z, y]) => new THREE.Vector3(0, y, z)));
  // Una barra curva hecha de tramos rectos que siguen el perfil.
  const bar = (curve: THREE.CatmullRomCurve3, steps: number, w: number, h: number, x: number, hex: number, drop = 0) => {
    const length = curve.getLength() / steps;
    for (let i = 0; i < steps; i++) {
      const at = curve.getPointAt((i + 0.5) / steps), t = curve.getTangentAt((i + 0.5) / steps);
      // Corrida hacia el lado de abajo y de atrás de la curva: el hierro queda tapado por la madera.
      box(w, h, length * 1.15, x, at.y + drop * t.z, at.z - drop * t.y, hex, Math.atan2(-t.y, t.z));
    }
  };

  const L = b.seat.length;
  // El perfil del banco: labio del asiento, asiento, curva y respaldo.
  const shape = profile([
    [0.27, 0.385], [0.23, 0.435], [0.1, 0.445], [-0.08, 0.425], [-0.17, 0.44],
    [-0.225, 0.52], [-0.27, 0.68], [-0.315, 0.84], [-0.36, 0.9],
  ]);
  const slats = 15;
  for (let i = 0; i < slats; i++) {
    const u = (i + 0.5) / slats;
    const at = shape.getPointAt(u), t = shape.getTangentAt(u);
    box(L, 0.022, 0.05, 0, at.y, at.z, b.wood, Math.atan2(-t.y, t.z));
  }
  // Costados de hierro: el soporte que sigue a los listones por debajo y dos patas curvas.
  const front = profile([[0.2, 0.4], [0.17, 0.26], [0.2, 0.1], [0.27, 0]]);
  const back = profile([[-0.14, 0.41], [-0.16, 0.26], [-0.22, 0.1], [-0.32, 0]]);
  for (const x of [-L / 2 + 0.3, L / 2 - 0.3]) {
    bar(shape, 14, 0.04, 0.03, x, b.legs, 0.026);
    bar(front, 5, 0.04, 0.045, x, b.legs);
    bar(back, 5, 0.04, 0.045, x, b.legs);
    // Travesaño entre las patas.
    box(0.03, 0.035, 0.36, x, 0.24, 0.005, b.legs);
  }

  const geometry = mergeGeometries(parts);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: { ...sun.uniforms } }),
  );
  const x = at ? at.x : b.position[0], z = at ? at.z : b.position[2];
  mesh.position.set(x, b.position[1] + heightAt(x, z), z);
  mesh.rotation.y = at ? at.heading : b.heading;
  mesh.updateMatrixWorld();
  // Los bancos lejanos quedan fuera de la sombra que se calcula, la del árbol.
  if (at) return mesh;
  sun.addCaster(
    geometry,
    new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: depthFragment, side: THREE.DoubleSide }),
    mesh.matrixWorld,
  );
  return mesh;
}

/**
 * La sombra de quien mira. No hay cuerpo que dibujar: solo una silueta que el
 * sol proyecta en el suelo, de pie o sentada. eye: dónde están los ojos;
 * heading: hacia dónde apunta el cuerpo, en radianes alrededor de la vertical.
 */
export function castViewerShadow(sun: Sun, eye: THREE.Vector3, heading: number, seated: boolean): void {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => parts.push(g.translate(x, y, z));
  // Medidas desde los ojos hacia abajo; el cuerpo mira hacia +z.
  add(new THREE.SphereGeometry(0.105, 12, 8), 0, 0.02, -0.06);
  add(new THREE.CapsuleGeometry(0.16, 0.34, 4, 10).scale(1.25, 1, 0.75), 0, -0.47, -0.08);
  if (seated) {
    for (const x of [-0.1, 0.1]) {
      add(new THREE.CapsuleGeometry(0.07, 0.34, 3, 8).rotateX(Math.PI / 2), x, -0.68, 0.16);
      add(new THREE.CapsuleGeometry(0.055, 0.36, 3, 8), x, -0.93, 0.4);
    }
  } else {
    for (const x of [-0.1, 0.1]) add(new THREE.CapsuleGeometry(0.075, 0.72, 3, 8), x, -1.14, -0.08);
  }
  const matrix = new THREE.Matrix4().makeRotationY(heading).setPosition(eye);
  sun.addCaster(
    mergeGeometries(parts),
    new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: depthFragment, side: THREE.DoubleSide }),
    matrix,
  );
}
