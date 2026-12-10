import * as THREE from 'three';
import type { Art } from '../art/direction';
import { Rng } from '../sim/rng';
import { AXIS_POINTS, type Canopy } from '../sim/canopy';
import type { Tree } from '../sim/tree';
import type { WindParams } from '../sim/wind';
import { createCanopyFlowerGeometry } from './flowerGeometry';
import { QUAT_ROTATE, flowerFragment, flowerUniforms } from './flowerLayer';
import { Sun, depthFragment, sunlightGlsl } from './sun';
import { windGlsl, windUniforms } from './windGlsl';

const barkVertex = /* glsl */ `
attribute float aFlex;
attribute vec3 aAxis;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vRest;
varying vec3 vAxis;
${windGlsl}
void main() {
  vec3 world = position + sway(position, aFlex);
  vNormal = normal;
  vWorld = world;
  // La corteza se calcula sobre la rama en reposo: no debe resbalar cuando se mece.
  vRest = position;
  vAxis = aAxis;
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
varying vec3 vRest;
varying vec3 vAxis;
${sunlightGlsl}
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
vec3 hash33(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
// Corteza de jacarandá: placas chicas y alargadas, como escamas, separadas por
// grietas finas. Devuelve la distancia a la grieta más cercana (0 en la grieta)
// y un número propio de cada placa.
vec2 plates(vec3 p, vec3 axis) {
  // Las placas son unas tres veces más largas que anchas, a lo largo de la rama.
  vec3 q = (p - axis * dot(p, axis) * 0.68) * 62.0;
  // Solo se miran las ocho celdas alrededor de la esquina más cercana: con los
  // centros en la mitad interior de cada celda alcanza, y cuesta un tercio.
  vec3 cell = floor(q - 0.5), f = q - cell;
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  for (int k = 0; k <= 1; k++) for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) {
    vec3 o = vec3(float(i), float(j), float(k));
    vec3 r = hash33(cell + o);
    float d = length(o + 0.25 + 0.5 * r - f);
    if (d < d1) { d2 = d1; d1 = d; id = r.x; } else if (d < d2) { d2 = d; }
  }
  return vec2(d2 - d1, id);
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 axis = normalize(vAxis);
  vec2 plate = plates(vRest, axis);
  // De lejos las grietas son más finas que un píxel: se funden en vez de titilar.
  float far = smoothstep(0.25, 0.9, length(fwidth(vRest)) * 62.0);
  float crack = mix(smoothstep(0.0, 0.16, plate.x), 0.8, far);
  // Cada placa tiene su grano y se levanta apenas en los bordes.
  float grain = noise3(vRest * vec3(150.0, 40.0, 150.0)) * (1.0 - far);
  float h = crack * (0.8 + 0.2 * grain) + 0.1 * plate.y * (1.0 - far);
  // El relieve desvía la normal: así las grietas toman luz y sombra de verdad.
  // La pendiente sale de comparar con los píxeles vecinos, sin volver a calcular la corteza.
  vec3 dpdx = dFdx(vRest), dpdy = dFdy(vRest);
  vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 slope = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  n = normalize(abs(det) * n - 0.0016 * slope);

  // Gris pardo claro; cada placa con su tono, algunas más grises, y las grietas oscuras.
  float tone = mix(1.0, 0.82 + 0.36 * plate.y, 1.0 - far);
  vec3 albedo = uBark * tone * mix(0.42, 1.0, crack) * (0.92 + 0.16 * grain);
  albedo = mix(albedo, albedo.ggg * vec3(1.02, 1.0, 0.97), 0.35 * step(0.6, plate.y) * (1.0 - far));
  // De lejos ya no se ven las placas, pero sí los surcos largos de la corteza.
  albedo *= 1.0 - 0.34 * far * smoothstep(0.35, 0.75, noise3(vRest * vec3(24.0, 5.0, 24.0)));
  // Manchas grandes, más claras o más oscuras, de sol y de años.
  albedo *= 0.88 + 0.24 * noise3(vRest * 2.3 + 11.0);
  // Algo de verdín en las partes que miran al cielo y cerca del suelo.
  float moss = smoothstep(0.55, 0.8, noise3(vRest * 3.1)) * smoothstep(1.6, 0.2, vRest.y) * 0.3;
  albedo = mix(albedo, vec3(0.24, 0.27, 0.16), moss);
  // Unas pocas manchas de liquen: costras claras, gris verdosas, de bordes
  // comidos, y muy de vez en cuando una amarilla. Solo en zonas del tronco, no parejo.
  float where = smoothstep(0.5, 0.75, noise3(vRest * 2.6 + 40.0));
  float spot = noise3(vRest * 21.0 + 5.0) + 0.25 * (noise3(vRest * 70.0) - 0.5);
  float lichen = where * smoothstep(0.73, 0.8, spot);
  vec3 crust = mix(vec3(0.6, 0.63, 0.57), vec3(0.58, 0.55, 0.3), step(0.86, noise3(vRest * 6.0 + 90.0)));
  albedo = mix(albedo, crust * (0.85 + 0.15 * crack), lichen * 0.38);
  float direct = clamp(dot(n, uSunDir), 0.0, 1.0) * sunlight(vWorld + n * 0.03, 0.003, h * 6.28);
  vec3 ambient = mix(uBounce, uSky, n.y * 0.5 + 0.5) * 1.15 * mix(0.6, 1.0, crack);
  gl_FragColor = vec4(albedo * (uSun * direct + ambient), 1.0);
  #include <colorspace_fragment>
}`;

const canopyVertex = /* glsl */ `
attribute float aAlong;
attribute vec3 aPos;
attribute vec4 aQuat;
attribute vec4 aMisc; // tamaño, semilla, flexibilidad, sombra propia
attribute vec3 aAnchor;
attribute float aShed;
uniform vec2 uRegrow;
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
  // El lugar de una flor caída queda vacío un rato; después asoma un pimpollo y se abre.
  float open = smoothstep(uRegrow.x, uRegrow.x + uRegrow.y, uTime - aShed);
  vec3 world = aPos + move + rotate(aQuat, position * aMisc.x * open);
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

const stalkVertex = /* glsl */ `
attribute vec3 aAnchor;
attribute vec2 aMisc; // flexibilidad, sombra propia
varying float vLight;
${windGlsl}
void main() {
  // Se mece igual que las flores que sostiene.
  vec3 world = position + sway(aAnchor, aMisc.x);
  vLight = aMisc.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const stalkFragment = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uBounce;
uniform vec3 uBark;
varying float vLight;
void main() {
  // El mismo color de la corteza: son la continuación de las ramitas.
  vec3 albedo = uBark * 0.5;
  gl_FragColor = vec4(albedo * (uSun * 0.45 * vLight + 0.58 * (uSky + uBounce)), 1.0);
  #include <colorspace_fragment>
}`;

const pedicelVertex = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aStem;
attribute vec4 aMisc; // tamaño, semilla, flexibilidad, sombra propia
attribute vec3 aAnchor;
attribute float aShed;
uniform vec2 uRegrow;
varying float vLight;
${windGlsl}
void main() {
  vec3 move = sway(aAnchor, aMisc.z);
  // El tallito existe mientras exista su flor: cae con ella y vuelve a crecer con el pimpollo.
  float open = smoothstep(uRegrow.x, uRegrow.x + uRegrow.y, uTime - aShed);
  vec3 along = mix(aStem, aPos, position.y * open) + move;
  // Una cinta finísima que siempre da la cara a quien mira.
  vec3 side = normalize(cross(aPos - aStem, cameraPosition - along));
  vec3 world = along + side * position.x * 0.0022 * open;
  vLight = aMisc.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const leafVertex = /* glsl */ `
attribute vec3 aPos;
attribute vec4 aQuat;
attribute vec4 aMisc; // largo, semilla, flexibilidad, sombra propia
attribute vec3 aAnchor;
varying vec3 vNormal;
varying float vSeed;
varying float vLight;
varying float vAlong;
${QUAT_ROTATE}
${windGlsl}
void main() {
  vec3 move = sway(aAnchor, aMisc.z);
  // La hoja es liviana: la punta se mueve más que el pie, y despacio.
  float ph = aMisc.y * 40.0;
  float s = length(windAt(aAnchor, uTime));
  float tip = position.y * position.y * aMisc.x;
  move += tip * (0.02 + 0.07 * s) * vec3(sin(0.9 * uTime + ph), 0.6 * sin(0.7 * uTime + 1.7 * ph), sin(1.1 * uTime + 0.6 * ph));
  vec3 world = aPos + move + rotate(aQuat, position * aMisc.x);
  vNormal = rotate(aQuat, normal);
  vSeed = aMisc.y;
  vLight = aMisc.w;
  vAlong = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const leafFragment = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uBounce;
uniform vec3 uLeaf;
varying vec3 vNormal;
varying float vSeed;
varying float vLight;
varying float vAlong;
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 albedo = uLeaf * (0.8 + 0.4 * vSeed) * mix(0.85, 1.1, vAlong);
  float ndl = dot(n, uSunDir);
  // Hoja fina: de frente refleja, a contraluz se enciende.
  float direct = clamp(ndl * 0.6 + 0.4, 0.0, 1.0) + 0.6 * clamp(-ndl, 0.0, 1.0);
  vec3 ambient = mix(uBounce, uSky, n.y * 0.5 + 0.5);
  gl_FragColor = vec4(albedo * (uSun * direct * vLight + ambient), 1.0);
  #include <colorspace_fragment>
}`;

/** Dibuja el árbol: ramas y racimos. Lee el esqueleto; no lo modifica. */
export class TreeLayer {
  readonly object = new THREE.Group();
  private shed: THREE.InstancedBufferAttribute;

  constructor(tree: Tree, private canopy: Canopy, art: Art, sun: Sun, wind: WindParams, time: { value: number }) {
    const wu = { ...windUniforms(wind, time), uRegrow: { value: new THREE.Vector2(canopy.params.regrowDelay, canopy.params.regrowTime) } };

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

    const flowers = buildCanopy(tree, canopy, sun.dir);
    this.shed = flowers.getAttribute('aShed') as THREE.InstancedBufferAttribute;
    const flowerMesh = new THREE.Mesh(
      flowers,
      new THREE.ShaderMaterial({
        vertexShader: canopyVertex,
        fragmentShader: flowerFragment,
        side: THREE.DoubleSide,
        defines: { CANOPY: 1 },
        uniforms: { ...wu, ...flowerUniforms(art, sun) },
      }),
    );
    flowerMesh.frustumCulled = false;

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

    // Las hojas no proyectan sombra: son pocas y finas, y en el mapa de sombras solo agregarían ruido.
    const leaves = new THREE.Mesh(
      buildLeaves(tree, canopy, art, sun.dir),
      new THREE.ShaderMaterial({
        vertexShader: leafVertex,
        fragmentShader: leafFragment,
        side: THREE.DoubleSide,
        uniforms: { ...wu, ...sun.uniforms, uLeaf: { value: new THREE.Color(art.tree.leaf) } },
      }),
    );
    leaves.frustumCulled = false;
    leaves.name = 'leaves';

    const stalks = new THREE.Mesh(
      buildStalks(tree, canopy, sun.dir),
      new THREE.ShaderMaterial({
        vertexShader: stalkVertex,
        fragmentShader: stalkFragment,
        side: THREE.DoubleSide,
        uniforms: { ...wu, ...sun.uniforms, uBark: { value: new THREE.Color(art.tree.bark) } },
      }),
    );
    stalks.frustumCulled = false;
    stalks.name = 'stalks';

    // Un tallito por flor: comparte con las corolas todos sus datos, así que cae y rebrota con ellas.
    const ribbon = new THREE.InstancedBufferGeometry();
    ribbon.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    ribbon.setIndex([0, 1, 2, 1, 3, 2]);
    for (const name of ['aPos', 'aMisc', 'aAnchor', 'aShed']) ribbon.setAttribute(name, flowers.getAttribute(name));
    ribbon.setAttribute('aStem', new THREE.InstancedBufferAttribute(canopy.stem, 3));
    ribbon.instanceCount = canopy.count;
    const pedicels = new THREE.Mesh(
      ribbon,
      new THREE.ShaderMaterial({
        vertexShader: pedicelVertex,
        fragmentShader: stalkFragment,
        side: THREE.DoubleSide,
        uniforms: { ...wu, ...sun.uniforms, uBark: { value: new THREE.Color(art.tree.bark) } },
      }),
    );
    pedicels.frustumCulled = false;
    pedicels.name = 'pedicels';

    this.object.add(bark, flowerMesh, stalks, pedicels);
    if (art.tree.leafy > 0) this.object.add(leaves);
  }

  /** Vuelve a leer qué flores quedan en la copa: solo los lugares que cambiaron. */
  update(): void {
    const changed = this.canopy.changed;
    if (!changed.length) return;
    this.shed.clearUpdateRanges();
    // Si cambiaron muchas de golpe (al armar el pasado), se sube todo.
    if (changed.length <= 64) for (const i of changed) this.shed.addUpdateRange(i, 1);
    this.shed.needsUpdate = true;
    changed.length = 0;
  }
}

/**
 * Un tubo por segmento. Las ramas gruesas llevan más caras y más anillos que
 * las ramitas, y el pie del tronco se abre en raíces que entran en la tierra.
 */
function buildBranches(tree: Tree): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], flex: number[] = [], axes: number[] = [], index: number[] = [];
  const u = new THREE.Vector3(), v = new THREE.Vector3(), t = new THREE.Vector3();
  const ref = new THREE.Vector3(), c = new THREE.Vector3();
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), ta = new THREE.Vector3(), tb = new THREE.Vector3();

  const ring = (center: THREE.Vector3, tangent: THREE.Vector3, radius: number, bend: number, sides: number, trunk: boolean): number => {
    const start = positions.length / 3;
    ref.set(0, 0, 1);
    if (Math.abs(tangent.z) > 0.9) ref.set(1, 0, 0);
    u.crossVectors(tangent, ref).normalize();
    v.crossVectors(tangent, u);
    // Cerca del suelo el tronco se ensancha y se abre en raíces desiguales.
    const foot = trunk ? Math.max(0, 1 - Math.max(center.y, -0.1) / 0.75) : 0;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const cs = Math.cos(a), sn = Math.sin(a);
      const nx = u.x * cs + v.x * sn, ny = u.y * cs + v.y * sn, nz = u.z * cs + v.z * sn;
      let r = radius;
      if (trunk) {
        const root = 0.5 + 0.5 * Math.cos(5 * a + 1.3 * Math.sin(2 * a + 0.7));
        r *= 1 + foot * foot * (0.3 + 1.0 * root * root);
        // El tronco no es un cilindro: tiene bultos suaves.
        r *= 1 + 0.07 * Math.sin(3 * a + center.y * 4.1) + 0.04 * Math.sin(7 * a - center.y * 9.3);
      }
      positions.push(center.x + nx * r, center.y + ny * r, center.z + nz * r);
      normals.push(nx, ny, nz);
      flex.push(bend);
      axes.push(tangent.x, tangent.y, tangent.z);
    }
    return start;
  };
  const join = (a: number, b: number, sides: number) => {
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      index.push(a + k, a + k1, b + k, a + k1, b + k1, b + k);
    }
  };

  for (let i = 1; i < tree.count; i++) {
    const q = tree.parent[i];
    const rb = tree.radius[i];
    // Cada rama nace ancha de su madre y se afina: las horquetas quedan llenas.
    const ra = Math.min(tree.radius[q], rb * 1.9);
    const thick = rb > 0.09;
    const sides = thick ? 16 : rb > 0.035 ? 8 : 5;
    const steps = thick ? 4 : 1;
    pa.fromArray(tree.pos, q * 3); pb.fromArray(tree.pos, i * 3);
    ta.fromArray(tree.tangent, q * 3); tb.fromArray(tree.tangent, i * 3);
    let prev = -1;
    // El primer tramo del tronco arranca bajo tierra.
    const from = q === 0 ? -1 : 0;
    for (let k = from; k <= steps; k++) {
      const f = k / steps;
      c.copy(pa).lerp(pb, Math.max(f, 0));
      if (k < 0) c.addScaledVector(ta, -0.3);
      t.copy(ta).lerp(tb, Math.max(f, 0)).normalize();
      const r = ra + (rb - ra) * Math.max(f, 0);
      const bend = tree.flex[q] + (tree.flex[i] - tree.flex[q]) * Math.max(f, 0);
      const cur = ring(c, t, r, bend, sides, thick && c.y < 1.6);
      if (prev >= 0) join(prev, cur, sides);
      prev = cur;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('aFlex', new THREE.Float32BufferAttribute(flex, 1));
  g.setAttribute('aAxis', new THREE.Float32BufferAttribute(axes, 3));
  g.setIndex(index);
  return g;
}

/** Cuánto sol llega a cada racimo: lo tapan los racimos que tiene entre él y el sol. */
function shadeOf(tree: Tree, anchors: number[], sunDir: THREE.Vector3): Float32Array {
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
  return shade;
}

/**
 * Los ejes de los racimos, que salen de las ramitas. De ellos cuelga cada
 * corola por su tallito (ver pedicelVertex). Sin esto las flores parecen
 * flotar cerca de la rama; cuando caen, queda el eje pelado.
 */
function buildStalks(tree: Tree, canopy: Canopy, sunDir: THREE.Vector3): THREE.BufferGeometry {
  const shade = shadeOf(tree, canopy.anchors, sunDir);
  const positions: number[] = [], anchors: number[] = [], misc: number[] = [], index: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  const u = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), alt = new THREE.Vector3(1, 0, 0);
  let anchor = 0;
  const vertex = (p: THREE.Vector3, ox: THREE.Vector3, oy: THREE.Vector3, cx: number, cy: number) => {
    const tip = canopy.anchors[anchor];
    positions.push(p.x + ox.x * cx + oy.x * cy, p.y + ox.y * cx + oy.y * cy, p.z + ox.z * cx + oy.z * cy);
    anchors.push(tree.pos[tip * 3], tree.pos[tip * 3 + 1], tree.pos[tip * 3 + 2]);
    misc.push(tree.flex[tip], 0.3 + 0.7 * shade[anchor]);
    return positions.length / 3 - 1;
  };
  // Un tubo de tres caras que sigue la curva del eje y se afina hacia la punta.
  for (let i = 0; i < canopy.axisAnchor.length; i++) {
    anchor = canopy.axisAnchor[i];
    // Nace con algo menos que el grosor de la ramita que lo lleva.
    const r0 = Math.min(0.009, tree.radius[canopy.anchors[anchor]] * 0.65);
    let prev = -1;
    for (let m = 0; m < AXIS_POINTS; m++) {
      const at = (i * AXIS_POINTS + m) * 3;
      a.fromArray(canopy.axes, at);
      b.fromArray(canopy.axes, m < AXIS_POINTS - 1 ? at + 3 : at - 3);
      d.subVectors(b, a).normalize();
      u.crossVectors(d, Math.abs(d.y) > 0.9 ? alt : up).normalize();
      // En el último punto la dirección está al revés: el marco tiene que girar para el mismo lado.
      if (m === AXIS_POINTS - 1) u.negate();
      v.crossVectors(d, u);
      const r = r0 + (0.0025 - r0) * (m / (AXIS_POINTS - 1));
      const start = positions.length / 3;
      for (let k = 0; k < 3; k++) {
        const th = (k / 3) * Math.PI * 2;
        vertex(a, u, v, Math.cos(th) * r, Math.sin(th) * r);
      }
      if (prev >= 0) {
        for (let k = 0; k < 3; k++) {
          const k1 = (k + 1) % 3;
          index.push(prev + k, prev + k1, start + k, prev + k1, start + k1, start + k);
        }
      }
      prev = start;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aAnchor', new THREE.Float32BufferAttribute(anchors, 3));
  g.setAttribute('aMisc', new THREE.Float32BufferAttribute(misc, 2));
  g.setIndex(index);
  return g;
}

/**
 * Hojas: el jacarandá florece casi pelado, pero no del todo. Unas pocas hojas
 * plumosas, de un verde nuevo, asoman entre los racimos. Cada una es un raquis
 * con sus pinas a los costados, como un helecho.
 */
function buildLeaves(tree: Tree, canopy: Canopy, art: Art, sunDir: THREE.Vector3): THREE.InstancedBufferGeometry {
  const c = art.tree;
  const rng = new Rng(tree.count + 17);
  const anchors = canopy.anchors;
  const shade = shadeOf(tree, anchors, sunDir);

  // Una hoja, de largo 1 a lo largo de +Y, apenas arqueada.
  const positions: number[] = [], normals: number[] = [];
  const pairs = 10;
  for (let i = 0; i < pairs; i++) {
    const f = (i + 0.6) / pairs;
    const len = 0.3 * Math.sin(Math.PI * (0.15 + 0.8 * f));
    // Pinas anchas, que se tocan: de lejos una hoja es una mancha, no un peine de líneas finas.
    const half = 0.5 / pairs;
    const sag = -0.18 * f * f;
    for (const sideSign of [-1, 1]) {
      // Cada pina sale hacia el costado y hacia la punta, y cae un poco.
      const tx = sideSign * len, ty = f + len * 0.45, tz = sag - len * 0.25;
      positions.push(0, f - half, sag, 0, f + half, sag, tx, ty, tz);
      const nx = sideSign * 0.25;
      normals.push(nx, 0.1, 1, nx, 0.1, 1, nx, 0.1, 1);
    }
  }

  const aPos: number[] = [], aQuat: number[] = [], aMisc: number[] = [], aAnchor: number[] = [];
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  const q = new THREE.Quaternion(), roll = new THREE.Quaternion();
  anchors.forEach((tip, index) => {
    if (rng.next() > c.leafy) return;
    const tx = tree.pos[tip * 3], ty = tree.pos[tip * 3 + 1], tz = tree.pos[tip * 3 + 2];
    const count = 1 + Math.floor(rng.next() * 3);
    for (let j = 0; j < count; j++) {
      // Sale de la ramita hacia afuera y se vence por su peso.
      dir.fromArray(tree.tangent, tip * 3).multiplyScalar(0.6);
      dir.x += rng.gauss() * 0.7; dir.y += rng.gauss() * 0.35 - 0.15; dir.z += rng.gauss() * 0.7;
      dir.normalize();
      roll.setFromAxisAngle(up, rng.next() * Math.PI * 2);
      q.setFromUnitVectors(up, dir).multiply(roll);
      aPos.push(tx, ty, tz);
      aQuat.push(q.x, q.y, q.z, q.w);
      aMisc.push(c.leafLength * rng.range(0.65, 1.25), rng.next(), tree.flex[tip], 0.3 + 0.7 * shade[index]);
      aAnchor.push(tx, ty, tz);
    }
  });

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(aPos), 3));
  g.setAttribute('aQuat', new THREE.InstancedBufferAttribute(new Float32Array(aQuat), 4));
  g.setAttribute('aMisc', new THREE.InstancedBufferAttribute(new Float32Array(aMisc), 4));
  g.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(new Float32Array(aAnchor), 3));
  g.instanceCount = aPos.length / 3;
  return g;
}

/** Los racimos: las corolas que la simulación tiene en la copa, con su luz. */
function buildCanopy(tree: Tree, canopy: Canopy, sunDir: THREE.Vector3): THREE.InstancedBufferGeometry {
  const n = canopy.count;
  const shade = shadeOf(tree, canopy.anchors, sunDir);
  const aMisc = new Float32Array(n * 4), aAnchor = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const anchor = Math.floor(k / canopy.per);
    const tip = canopy.anchors[anchor];
    aMisc[k * 4] = canopy.size[k];
    aMisc[k * 4 + 1] = canopy.seed[k];
    aMisc[k * 4 + 2] = tree.flex[tip];
    // Dentro del racimo, el lado que mira al sol queda más iluminado.
    const facing = 0.5 + 0.5 * (canopy.side[k * 3] * sunDir.x + canopy.side[k * 3 + 1] * sunDir.y + canopy.side[k * 3 + 2] * sunDir.z);
    aMisc[k * 4 + 3] = 0.22 + 0.78 * shade[anchor] * (0.55 + 0.45 * facing);
    aAnchor.set(tree.pos.subarray(tip * 3, tip * 3 + 3), k * 3);
  }
  const aPos = canopy.pos, aQuat = canopy.quat;
  const shed = new THREE.InstancedBufferAttribute(canopy.shed, 1);
  shed.setUsage(THREE.DynamicDrawUsage);

  const source = createCanopyFlowerGeometry();
  const g = new THREE.InstancedBufferGeometry();
  g.index = source.index;
  for (const name of Object.keys(source.attributes)) g.setAttribute(name, source.attributes[name]);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3));
  g.setAttribute('aQuat', new THREE.InstancedBufferAttribute(aQuat, 4));
  g.setAttribute('aMisc', new THREE.InstancedBufferAttribute(aMisc, 4));
  g.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(aAnchor, 3));
  g.setAttribute('aShed', shed);
  g.instanceCount = n;
  return g;
}
