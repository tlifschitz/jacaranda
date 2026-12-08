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
 * Banco de plaza: listones de madera pintados de verde sobre dos patas
 * oscuras. No es un modelo detallado; alcanza con que se lo reconozca.
 */
export function createBench(art: Art, sun: Sun): THREE.Mesh {
  const b = art.bench;
  const parts: THREE.BufferGeometry[] = [];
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

  const L = b.seat.length;
  // Asiento: cuatro listones.
  for (let i = 0; i < 4; i++) box(L, 0.032, 0.09, 0, 0.44, -0.165 + i * 0.11, b.wood);
  // Respaldo: tres listones, echado hacia atrás.
  for (let i = 0; i < 3; i++) box(L, 0.09, 0.03, 0, 0.6 + i * 0.12, -0.25 - i * 0.03, b.wood, -0.22);
  // Patas y soportes.
  for (const x of [-0.72, 0.72]) {
    box(0.06, 0.44, 0.07, x, 0.22, 0.16, b.legs);
    box(0.06, 0.92, 0.07, x, 0.46, -0.24, b.legs, -0.1);
    box(0.06, 0.05, 0.46, x, 0.4, -0.04, b.legs);
    box(0.06, 0.04, 0.44, x, 0.63, -0.03, b.legs);
  }

  const geometry = mergeGeometries(parts);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: { ...sun.uniforms } }),
  );
  mesh.position.set(b.position[0], b.position[1] + heightAt(b.position[0], b.position[2]), b.position[2]);
  mesh.rotation.y = b.heading;
  mesh.updateMatrixWorld();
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
