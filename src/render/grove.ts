import * as THREE from 'three';
import type { Art } from '../art/direction';
import { heightAt } from '../sim/ground';
import { Canopy, type CanopyParams } from '../sim/canopy';
import { defaultTree, growTree } from '../sim/tree';
import type { WindParams } from '../sim/wind';
import { Sun } from './sun';
import { TreeLayer } from './treeLayer';

/**
 * Los otros jacarandás del parque.
 *
 * No se simulan. Al cargar se hacen crecer unos pocos árboles distintos del
 * protagonista, cada uno con su propio ramaje; a cada uno se le sacan dos
 * "fotos", de frente y de atrás, y se lo descarta. Cada árbol lejano es una de
 * esas fotos parada sobre el pasto, de cara a quien mira. Como quien mira no
 * camina, la trampa no se nota, y dibujarlos cuesta lo que unos rectángulos.
 *
 * Bajo cada uno, el piso lleva su mancha violeta y su sombra: van pintadas en
 * una textura chica que el suelo consulta una vez por píxel.
 */

const vertex = /* glsl */ `
uniform float uTime;
attribute vec3 aRoot;
attribute float aPhase;
varying vec2 vUv;
varying float vTint;
varying float vFar;
void main() {
  vUv = uv;
  vTint = fract(aPhase * 0.618);
  vec3 p = position;
  // Se mece apenas, más cuanto más arriba.
  float h = p.y - aRoot.y;
  float sway = 0.0005 * h * h * (sin(uTime * 0.55 + aPhase) + 0.5 * sin(uTime * 1.3 + aPhase * 2.1));
  p.xz += sway * vec2(0.85, 0.5);
  vFar = length(aRoot.xz - cameraPosition.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
uniform sampler2D uShot;
uniform vec3 uHaze;
uniform float uVeil;
varying vec2 vUv;
varying float vFar;
varying float vTint;
void main() {
  vec4 t = texture2D(uShot, vUv);
  if (t.a < 0.08) discard;
  // La foto se tomó sobre un fondo vacío: en los bordes hay que deshacer la mezcla.
  vec3 c = t.rgb / t.a;
  // Ningún árbol tiene el mismo violeta: unos más azules y apagados, otros más cálidos.
  c *= mix(vec3(0.86, 0.92, 1.04), vec3(1.08, 1.0, 0.94), vTint);
  // Cuanto más lejos, más aire por delante.
  c = mix(c, uHaze, uVeil * smoothstep(14.0, 110.0, vFar));
  gl_FragColor = vec4(c, t.a);
  #include <colorspace_fragment>
}`;

/** Región del piso que cubre la textura de manchas: esquina (x, z) y lado, en metros. */
const AREA = { x: -110, z: -130, size: 220 };

export interface Grove {
  object: THREE.Group;
  /** Para el shader del suelo: rojo = flores caídas, verde = sombra. */
  stain: THREE.DataTexture;
  /** Esquina y lado de la región que cubre la textura. */
  area: THREE.Vector3;
}

export function createGrove(
  renderer: THREE.WebGLRenderer,
  art: Art,
  canopyParams: CanopyParams,
  wind: WindParams,
  eye: THREE.Vector3,
  time: { value: number },
): Grove {
  const g = art.grove;
  const toTree = Math.atan2(-eye.x, -eye.z);
  const clear = new THREE.Color();
  renderer.getClearColor(clear);
  const alpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);

  // Cada modelo tiene su propio sol, para que su sombra propia sea la suya y
  // no se mezcle con la del protagonista.
  const sun = new Sun(art);
  const sunDir = sun.dir;
  // Las fotos se toman con los bordes suavizados y se guardan en texturas simples.
  const film = new THREE.WebGLRenderTarget(g.resolution, g.resolution, { samples: 4 });
  const stage = new THREE.Scene();
  const shots: { texture: THREE.Texture; flipped: boolean; radius: number; top: number }[] = [];
  for (const model of g.models) {
    const seed = model.seed;
    const tree = growTree({ ...defaultTree, ...model });
    const layer = new TreeLayer(tree, new Canopy(canopyParams, tree), art, sun, wind, time);
    layer.update();
    sun.render(renderer);
    // Cuánto ocupa este árbol.
    let radius = 0, top = 0;
    for (let i = 0; i < tree.count; i++) {
      radius = Math.max(radius, Math.hypot(tree.pos[i * 3], tree.pos[i * 3 + 2]));
      top = Math.max(top, tree.pos[i * 3 + 1]);
    }
    radius += 1.3;
    top += 1.3;
    const camera = new THREE.OrthographicCamera(-radius, radius, top / 2, -top / 2, 1, 80);
    stage.add(layer.object);
    // Dos vistas: una de frente y otra desde el lado opuesto respecto del sol,
    // que se usa espejada. Así en las dos el sol queda donde debe.
    const front = toTree + (seed % 7) * 0.09;
    const sunAt = Math.atan2(sunDir.x, sunDir.z) + Math.PI;
    for (const turn of [0, 1]) {
      const a = turn ? 2 * sunAt - front : front;
      camera.position.set(-Math.sin(a) * 40, top / 2, -Math.cos(a) * 40);
      camera.lookAt(0, top / 2, 0);
      renderer.setRenderTarget(film);
      renderer.clear();
      renderer.render(stage, camera);
      renderer.setRenderTarget(null);
      const texture = new THREE.FramebufferTexture(g.resolution, g.resolution);
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      renderer.copyTextureToTexture(film.texture, texture);
      shots.push({ texture, flipped: turn > 0, radius, top });
    }
    // El modelo ya posó: se descarta.
    stage.remove(layer.object);
    layer.object.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
    sun.clearCasters();
  }
  film.dispose();
  sun.dispose();
  renderer.setClearColor(clear, alpha);
  const radius = shots.reduce((s, x) => s + x.radius, 0) / shots.length;
  const top = shots.reduce((s, x) => s + x.top, 0) / shots.length;

  // Un rectángulo por árbol, agrupados por foto.
  const object = new THREE.Group();
  const haze = new THREE.Color(g.haze);
  shots.forEach((shot, v) => {
    const pos: number[] = [], uv: number[] = [], root: number[] = [], phase: number[] = [], index: number[] = [];
    g.trees.forEach(([x, z, scale], i) => {
      if (i % shots.length !== v) return;
      const y = heightAt(x, z) - 0.05;
      // De cara a quien mira.
      const dx = eye.x - x, dz = eye.z - z;
      const d = Math.hypot(dx, dz);
      const rx = (dz / d) * shot.radius * scale, rz = (-dx / d) * shot.radius * scale;
      const h = shot.top * scale;
      const n = pos.length / 3;
      pos.push(x - rx, y, z - rz, x + rx, y, z + rz, x + rx, y + h, z + rz, x - rx, y + h, z - rz);
      const u0 = shot.flipped ? 1 : 0, u1 = 1 - u0;
      uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
      for (let k = 0; k < 4; k++) {
        root.push(x, y, z);
        phase.push(i * 1.7);
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    });
    if (!index.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 3));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { uShot: { value: shot.texture }, uHaze: { value: haze }, uVeil: { value: g.veil }, uTime: time },
        side: THREE.DoubleSide,
        // Los bordes de la copa se funden sin dejar de tapar lo que hay detrás.
        alphaToCoverage: true,
      }),
    );
    mesh.frustumCulled = false;
    object.add(mesh);
  });

  // Flores que caen de los árboles de media distancia: puntos que el shader
  // suelta y deja caer en ciclo, sin simulación ni memoria.
  {
    const f = g.falling;
    const start: number[] = [], cycle: number[] = [];
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    g.trees.forEach(([x, z, scale], i) => {
      if (Math.hypot(x - eye.x, z - eye.z) > f.within) return;
      const shot = shots[i % shots.length];
      const r = (shot.radius - 1.3) * scale, h = shot.top * scale;
      const floor = heightAt(x, z);
      for (let k = 0; k < f.perTree; k++) {
        const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 0.85;
        start.push(x + Math.cos(a) * d, floor + h * (0.5 + 0.35 * rnd()), z + Math.sin(a) * d);
        // Cada cuánto cae, en qué momento del ciclo, y a qué altura está el piso.
        cycle.push(f.every[0] + rnd() * (f.every[1] - f.every[0]), rnd() * 100, floor);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(start, 3));
    geometry.setAttribute('aCycle', new THREE.Float32BufferAttribute(cycle, 3));
    const size = new THREE.Vector2();
    const uHeight = { value: 1000 };
    const points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
uniform float uTime;
uniform float uHeight;
uniform float uSpeed;
uniform float uSize;
attribute vec3 aCycle;
void main() {
  float t = mod(uTime + aCycle.y, aCycle.x);
  vec3 p = position;
  p.y -= uSpeed * t;
  // Cae meciéndose y se la lleva un poco el aire.
  p.x += 0.35 * t + 0.22 * sin(t * 2.1 + aCycle.y);
  p.z += 0.2 * t + 0.22 * sin(t * 1.7 + aCycle.y * 1.3);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = max(1.6, uSize * projectionMatrix[1][1] * uHeight * 0.5 / gl_Position.w);
  // Al tocar el piso desaparece hasta la próxima vez.
  if (p.y < aCycle.z) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
        fragmentShader: /* glsl */ `
uniform vec3 uPetals;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  if (dot(q, q) > 0.25) discard;
  gl_FragColor = vec4(uPetals * 1.15, 1.0);
  #include <colorspace_fragment>
}`,
        uniforms: {
          uTime: time,
          uHeight,
          uSpeed: { value: f.speed },
          uSize: { value: f.size },
          uPetals: { value: new THREE.Color(g.petals) },
        },
      }),
    );
    points.frustumCulled = false;
    points.onBeforeRender = (r) => (uHeight.value = r.getDrawingBufferSize(size).y);
    object.add(points);
  }

  // Manchas y sombras en el piso.
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const crown = (radius - 1.3) * 0.95;
  // La sombra cae del lado opuesto al sol, tanto más lejos cuanto más alta la copa.
  const cast = (top * 0.62) / sunDir.y;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = AREA.x + ((i + 0.5) / N) * AREA.size, z = AREA.z + ((j + 0.5) / N) * AREA.size;
      let petals = 0, shade = 0;
      for (const [tx, tz, scale] of g.trees) {
        const r = crown * scale;
        const d = Math.hypot(x - tx, z - tz) / r;
        if (d < 2.2) petals = Math.max(petals, Math.exp(-d * d * 0.9));
        const s = Math.hypot(x - (tx - sunDir.x * cast * scale), z - (tz - sunDir.z * cast * scale)) / r;
        if (s < 1.2) shade = Math.max(shade, 1 - Math.min(1, Math.max(0, (s - 0.55) / 0.6)));
      }
      const o = (j * N + i) * 4;
      data[o] = Math.round(petals * 255);
      data[o + 1] = Math.round(shade * 255);
      data[o + 3] = 255;
    }
  }
  const stain = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  stain.minFilter = stain.magFilter = THREE.LinearFilter;
  stain.needsUpdate = true;

  return { object, stain, area: new THREE.Vector3(AREA.x, AREA.z, AREA.size) };
}
