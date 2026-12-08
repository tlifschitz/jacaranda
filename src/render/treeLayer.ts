import * as THREE from 'three';
import type { Art } from '../art/direction';
import { Rng } from '../sim/rng';
import type { Tree } from '../sim/tree';
import type { WindParams } from '../sim/wind';
import { createCanopyFlowerGeometry } from './flowerGeometry';
import { QUAT_ROTATE, flowerFragment, flowerUniforms } from './flowerLayer';
import { Sun, depthFragment, sunlightGlsl } from './sun';
import { windGlsl, windUniforms } from './windGlsl';

const barkVertex = /* glsl */ `
attribute float aFlex;
varying vec3 vNormal;
varying vec3 vWorld;
${windGlsl}
void main() {
  vec3 world = position + sway(position, aFlex);
  vNormal = normal;
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const barkFragment = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uBounce;
uniform vec3 uBark;
varying vec3 vNormal;
varying vec3 vWorld;
${sunlightGlsl}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 n = normalize(vNormal);
  // Corteza: vetas a lo largo de la rama, apenas insinuadas.
  float grain = hash(floor(vec2(atan(n.z, n.x) * 9.0, vWorld.y * 3.0)));
  vec3 albedo = uBark * (0.8 + 0.4 * grain);
  float direct = clamp(dot(n, uSunDir), 0.0, 1.0) * sunlight(vWorld + n * 0.03, 0.003, grain * 6.28);
  vec3 ambient = mix(uBounce, uSky, n.y * 0.5 + 0.5) * 1.15;
  gl_FragColor = vec4(albedo * (uSun * direct + ambient), 1.0);
  #include <colorspace_fragment>
}`;

const canopyVertex = /* glsl */ `
attribute float aAlong;
attribute vec3 aPos;
attribute vec4 aQuat;
attribute vec4 aMisc; // tamaño, semilla, flexibilidad, sombra propia
attribute vec3 aAnchor;
varying vec3 vNormal;
varying vec3 vView;
varying float vAlong;
varying float vSeed;
varying float vAge;
varying float vLight;
${QUAT_ROTATE}
${windGlsl}
void main() {
  // La flor sigue a la punta de su rama y además tiembla por su cuenta.
  vec3 move = sway(aAnchor, aMisc.z);
  float ph = aMisc.y * 40.0;
  float s = length(windAt(aAnchor, uTime));
  // Lento y casi nulo en calma: un temblor rápido en flores de pocos píxeles se ve como un titileo.
  move += 0.007 * s * vec3(sin(1.9 * uTime + ph), sin(1.6 * uTime + 1.7 * ph), sin(2.3 * uTime + 0.6 * ph));
  vec3 world = aPos + move + rotate(aQuat, position * aMisc.x);
  vNormal = rotate(aQuat, normal);
  vView = cameraPosition - world;
  vAlong = aAlong;
  vSeed = aMisc.y;
  vAge = 0.0;
  // Sombra propia de la copa: calculada una vez al armar el árbol, no cuadro a
  // cuadro, para que las flores no titilen al mecerse.
  vLight = aMisc.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const RADIAL = 6;

/** Dibuja el árbol: ramas y racimos. Lee el esqueleto; no lo modifica. */
export class TreeLayer {
  readonly object = new THREE.Group();

  constructor(tree: Tree, art: Art, sun: Sun, wind: WindParams, time: { value: number }) {
    const wu = windUniforms(wind, time);

    const branches = buildBranches(tree);
    const bark = new THREE.Mesh(
      branches,
      new THREE.ShaderMaterial({
        vertexShader: barkVertex,
        fragmentShader: barkFragment,
        uniforms: { ...wu, ...sun.uniforms, uBark: { value: new THREE.Color(art.tree.bark) } },
      }),
    );
    bark.frustumCulled = false;

    const flowers = buildCanopy(tree, art, sun.dir);
    const canopy = new THREE.Mesh(
      flowers,
      new THREE.ShaderMaterial({
        vertexShader: canopyVertex,
        fragmentShader: flowerFragment,
        side: THREE.DoubleSide,
        defines: { CANOPY: 1 },
        uniforms: { ...wu, ...flowerUniforms(art, sun) },
      }),
    );
    canopy.frustumCulled = false;

    // Las mismas formas, con el mismo movimiento, vistas desde el sol.
    const depth = (vertexShader: string) =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: depthFragment,
        side: THREE.DoubleSide,
        defines: { DEPTH_PASS: 1 },
        uniforms: { ...wu, uSunDir: sun.uniforms.uSunDir },
      });
    sun.addCaster(branches, depth(barkVertex));
    sun.addCaster(flowers, depth(canopyVertex));

    this.object.add(bark, canopy);
  }
}

/** Un tubo por segmento; los anillos de cada nodo comparten orientación para que no haya quiebres. */
function buildBranches(tree: Tree): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], flex: number[] = [], index: number[] = [];
  const u = new THREE.Vector3(), v = new THREE.Vector3(), t = new THREE.Vector3();
  const ref = new THREE.Vector3();

  const ring = (node: number, radius: number): number => {
    const start = positions.length / 3;
    t.fromArray(tree.tangent, node * 3);
    ref.set(0, 0, 1);
    if (Math.abs(t.z) > 0.9) ref.set(1, 0, 0);
    u.crossVectors(t, ref).normalize();
    v.crossVectors(t, u);
    for (let i = 0; i < RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const nx = u.x * c + v.x * s, ny = u.y * c + v.y * s, nz = u.z * c + v.z * s;
      positions.push(tree.pos[node * 3] + nx * radius, tree.pos[node * 3 + 1] + ny * radius, tree.pos[node * 3 + 2] + nz * radius);
      normals.push(nx, ny, nz);
      flex.push(tree.flex[node]);
    }
    return start;
  };

  for (let i = 1; i < tree.count; i++) {
    const q = tree.parent[i];
    const r = tree.radius[i];
    // Cada rama nace ancha de su madre y se afina: las horquetas quedan llenas.
    const a = ring(q, Math.min(tree.radius[q], r * 1.9));
    const b = ring(i, r);
    for (let k = 0; k < RADIAL; k++) {
      const k1 = (k + 1) % RADIAL;
      index.push(a + k, a + k1, b + k, a + k1, b + k1, b + k);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('aFlex', new THREE.Float32BufferAttribute(flex, 1));
  g.setIndex(index);
  return g;
}

/** De cada punta sale una panícula: un racimo piramidal de corolas que miran hacia afuera. */
function buildCanopy(tree: Tree, art: Art, sunDir: THREE.Vector3): THREE.InstancedBufferGeometry {
  const c = art.tree;
  const rng = new Rng(tree.count);
  // Florecen las puntas y también las ramitas finas que llevan a ellas.
  const anchors: number[] = [];
  for (let i = 1; i < tree.count; i++) if (tree.radius[i] <= c.floweringRadius && tree.pos[i * 3 + 1] > 2.6) anchors.push(i);
  const per = Math.max(15, Math.min(70, Math.round(c.flowers / anchors.length)));
  const n = per * anchors.length;
  const aPos = new Float32Array(n * 3), aQuat = new Float32Array(n * 4);
  const aMisc = new Float32Array(n * 4), aAnchor = new Float32Array(n * 3);
  const axis = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3(), q = new THREE.Quaternion(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();

  // Cuánto sol llega a cada racimo: lo tapan los racimos que tiene entre él y el sol.
  const shade = new Float32Array(anchors.length);
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i] * 3;
    let blockers = 0;
    for (let j = 0; j < anchors.length; j++) {
      if (i === j) continue;
      const b = anchors[j] * 3;
      const dx = tree.pos[b] - tree.pos[a], dy = tree.pos[b + 1] - tree.pos[a + 1], dz = tree.pos[b + 2] - tree.pos[a + 2];
      const along = dx * sunDir.x + dy * sunDir.y + dz * sunDir.z;
      if (along <= 0.05) continue;
      const off2 = dx * dx + dy * dy + dz * dz - along * along;
      // Cuenta entero si está en el camino del sol, y de a poco menos hacia los costados.
      blockers += Math.max(0, 1 - off2 / 0.16);
    }
    shade[i] = Math.exp(-0.55 * blockers);
  }

  let k = 0;
  let anchorIndex = -1;
  for (const tip of anchors) {
    anchorIndex++;
    const tx = tree.pos[tip * 3], ty = tree.pos[tip * 3 + 1], tz = tree.pos[tip * 3 + 2];
    // La panícula sigue la rama y busca la luz.
    axis.fromArray(tree.tangent, tip * 3).addScaledVector(up, 0.7).normalize();
    e1.crossVectors(axis, Math.abs(axis.y) > 0.9 ? side.set(1, 0, 0) : up).normalize();
    e2.crossVectors(axis, e1);
    const length = c.panicleLength * rng.range(0.7, 1.3);
    const width = c.panicleWidth * rng.range(0.8, 1.25);
    for (let j = 0; j < per; j++, k++) {
      const s = rng.next();
      const a = rng.next() * Math.PI * 2;
      // Más ancha en la base, afinada hacia la punta.
      const r = width * (1 - 0.65 * s) * Math.sqrt(rng.next());
      side.copy(e1).multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
      aPos[k * 3] = tx + axis.x * s * length + side.x * r;
      aPos[k * 3 + 1] = ty + axis.y * s * length + side.y * r;
      aPos[k * 3 + 2] = tz + axis.z * s * length + side.z * r;
      // Cada corola mira hacia afuera del racimo y algo hacia abajo.
      dir.copy(side).addScaledVector(axis, 0.35).addScaledVector(up, -0.45);
      dir.x += rng.gauss() * 0.3; dir.y += rng.gauss() * 0.3; dir.z += rng.gauss() * 0.3;
      q.setFromUnitVectors(up, dir.normalize());
      aQuat[k * 4] = q.x; aQuat[k * 4 + 1] = q.y; aQuat[k * 4 + 2] = q.z; aQuat[k * 4 + 3] = q.w;
      aMisc[k * 4] = c.flowerSize * rng.range(0.8, 1.2);
      aMisc[k * 4 + 1] = rng.next();
      aMisc[k * 4 + 2] = tree.flex[tip];
      // Dentro del racimo, el lado que mira al sol queda más iluminado.
      const facing = 0.5 + 0.5 * (side.x * sunDir.x + side.y * sunDir.y + side.z * sunDir.z);
      aMisc[k * 4 + 3] = 0.22 + 0.78 * shade[anchorIndex] * (0.55 + 0.45 * facing);
      aAnchor[k * 3] = tx; aAnchor[k * 3 + 1] = ty; aAnchor[k * 3 + 2] = tz;
    }
  }

  const source = createCanopyFlowerGeometry();
  const g = new THREE.InstancedBufferGeometry();
  g.index = source.index;
  for (const name of Object.keys(source.attributes)) g.setAttribute(name, source.attributes[name]);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3));
  g.setAttribute('aQuat', new THREE.InstancedBufferAttribute(aQuat, 4));
  g.setAttribute('aMisc', new THREE.InstancedBufferAttribute(aMisc, 4));
  g.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(aAnchor, 3));
  g.instanceCount = n;
  return g;
}
