import * as THREE from 'three';
import type { Art } from '../art/direction';
import { groundGlsl, pathAt, roughnessAt } from '../sim/ground';
import { Rng } from '../sim/rng';
import type { WindParams } from '../sim/wind';
import { Sun, sunlightGlsl } from './sun';
import { windGlsl, windUniforms } from './windGlsl';

const vertex = /* glsl */ `
attribute vec4 aTuft; // x, z, altura, semilla
varying vec3 vColor;
uniform vec3 uGrass;
uniform vec3 uGrassLight;
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
${windGlsl}
${sunlightGlsl}
${groundGlsl}
void main() {
  float seed = aTuft.w;
  float a = seed * 6.2832;
  float cs = cos(a), sn = sin(a);
  // position.y va de 0 en la base a 1 en la punta de cada brizna.
  vec3 p = vec3(position.x * cs - position.z * sn, position.y, position.x * sn + position.z * cs);
  p.xz *= 0.6 + 0.8 * fract(seed * 7.3);
  vec3 base = vec3(aTuft.x, groundHeight(aTuft.xy), aTuft.y);
  vec3 world = base + vec3(p.x, p.y * aTuft.z, p.z);
  // El viento peina las puntas; la base no se mueve.
  vec3 w = windAt(base + vec3(0.0, 0.3, 0.0), uTime);
  float bend = position.y * position.y * aTuft.z;
  world.xz += w.xz * bend * 0.9;
  world.xz += bend * 0.25 * vec2(sin(2.1 * uTime + seed * 40.0), sin(1.7 * uTime + seed * 23.0)) * (0.2 + length(w));

  vec3 albedo = mix(uGrass, uGrassLight, fract(seed * 3.7)) * mix(0.55, 1.15, position.y);
  float light = sunlightQuick(base);
  // Una brizna deja pasar la luz: se enciende a contraluz tanto como de frente.
  vColor = albedo * (uSun * (0.55 + 0.25 * uSunDir.y) * light + uSky);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const fragment = /* glsl */ `
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * Matas de pasto alrededor del árbol. No es cada brizna: a varios metros lo
 * que se llega a ver son las matas, y con eso alcanza para que el suelo deje
 * de ser un color pintado. Crecen donde el suelo pintado tiene pasto, faltan
 * en la tierra y en el sendero, y se mecen con el mismo viento que lo demás.
 */
export function createGrass(art: Art, sun: Sun, wind: WindParams, time: { value: number }): THREE.Mesh {
  const g = art.grass;
  const rng = new Rng(4711);

  // Una mata: unas pocas briznas que salen de un punto y se abren.
  const positions: number[] = [];
  for (let k = 0; k < g.blades; k++) {
    const a = (k / g.blades) * Math.PI * 2 + rng.range(-0.5, 0.5);
    const lean = rng.range(0.15, 0.6);
    const bx = Math.cos(a) * g.spread * 0.3, bz = Math.sin(a) * g.spread * 0.3;
    const tx = Math.cos(a) * g.spread * (0.4 + lean), tz = Math.sin(a) * g.spread * (0.4 + lean);
    const wx = -Math.sin(a) * g.width * 0.5, wz = Math.cos(a) * g.width * 0.5;
    const h = rng.range(0.65, 1);
    positions.push(bx - wx, 0, bz - wz, bx + wx, 0, bz + wz, tx, h, tz);
  }

  const tufts: number[] = [];
  const total = Math.round(Math.PI * g.radius * g.radius * g.density);
  for (let i = 0; i < total; i++) {
    const r = g.radius * Math.sqrt(rng.next());
    const a = rng.next() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    // Donde hay tierra o sendero no crece.
    const cover = Math.min(1, Math.max(0, (roughnessAt(x, z) - 0.1) / 0.3));
    if (rng.next() > cover || pathAt(x, z) > 0.2) continue;
    // Hacia el borde las matas se achican, para fundirse con el suelo pintado.
    const edge = Math.min(1, (g.radius - r) / (g.radius * 0.3));
    tufts.push(x, z, g.height * rng.range(0.6, 1.3) * edge, rng.next());
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aTuft', new THREE.InstancedBufferAttribute(new Float32Array(tufts), 4));
  geometry.instanceCount = tufts.length / 4;

  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.DoubleSide,
      uniforms: {
        ...windUniforms(wind, time),
        ...sun.uniforms,
        uGrass: { value: new THREE.Color(art.ground.grass) },
        uGrassLight: { value: new THREE.Color(art.ground.grassLight) },
      },
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}
