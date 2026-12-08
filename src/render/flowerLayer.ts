import * as THREE from 'three';
import type { Flowers } from '../sim/flowers';
import type { Art } from '../art/direction';
import type { Carpet } from '../sim/carpet';
import { createCanopyFlowerGeometry, createFlowerGeometry } from './flowerGeometry';
import { Sun, sunlightGlsl } from './sun';

export const QUAT_ROTATE = /* glsl */ `
vec3 rotate(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}`;

const vertex = /* glsl */ `
attribute float aAlong;
attribute vec3 aPos;
attribute vec4 aQuat;
attribute vec4 aMisc;
uniform float uTime;
uniform float uLife;
varying vec3 vNormal;
varying vec3 vView;
varying float vAlong;
varying float vSeed;
varying float vAge;
varying float vLight;
${QUAT_ROTATE}
${sunlightGlsl}
void main() {
  float size = aMisc.x;
  // Vida en el suelo, 0..1: fresca, marchita y al final deshecha. En el aire: 0.
  float age = aMisc.z < 0.0 ? 0.0 : clamp((uTime - aMisc.z) / uLife, 0.0, 1.0);
  // Conserva el violeta un buen rato; recién después se apaga y se pone parda.
  float wilt = smoothstep(0.3, 0.85, age);
  // Al marchitarse la corola se encoge; al final se deshace hasta desaparecer.
  float shrink = (1.0 - 0.2 * wilt) * (1.0 - smoothstep(0.88, 1.0, age));
  vec3 offset = rotate(aQuat, position * size * shrink);
  vec3 n = rotate(aQuat, normal);
  // Y se aplasta contra el piso: pierde altura, medida en el mundo y no en la
  // flor, y se desparrama apenas hacia los costados.
  float squash = 1.0 - 0.72 * wilt;
  offset.y *= squash;
  offset.xz *= 1.0 + 0.12 * wilt;
  n.y /= squash;
  vec3 world = vec3(aPos.x, aPos.y * squash * shrink, aPos.z) + offset;
  vNormal = normalize(n);
  vView = cameraPosition - world;
  vAlong = aAlong;
  vSeed = aMisc.y;
  // La recién caída es apenas más intensa que la que lleva unos minutos.
  vAge = max(0.2 * smoothstep(0.0, 0.05, age), wilt);
  vLight = sunlightQuick(aPos);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

export const flowerFragment = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uBounce;
uniform vec3 uLobe;
uniform vec3 uLobeAlt;
uniform vec3 uTube;
uniform vec3 uThroat;
uniform vec3 uWilted;
uniform float uTranslucency;
varying vec3 vNormal;
varying vec3 vView;
varying float vAlong;
varying float vSeed;
varying float vAge;
varying float vLight;
void main() {
  vec3 n = normalize(vNormal);
  bool inside = !gl_FrontFacing;
  if (inside) n = -n;

  // Color propio: tubo pálido, lóbulos violetas, garganta casi blanca.
  vec3 lobe = mix(uLobe, uLobeAlt, vSeed);
  vec3 albedo = mix(uTube, lobe, smoothstep(0.25, 0.85, vAlong));
#ifdef CANOPY
  // De lejos la garganta clara chispea; en la copa se la apaga.
  if (inside) albedo = mix(uThroat, lobe, 0.75);
#else
  if (inside) albedo = mix(uThroat, lobe, smoothstep(0.55, 1.0, vAlong));
#endif

  // Marchitado: primero pierde saturación, después se oscurece hacia el pardo.
  float fade = smoothstep(0.0, 0.6, vAge);
  float brown = smoothstep(0.35, 1.0, vAge);
  float grey = dot(albedo, vec3(0.3, 0.55, 0.15));
  albedo = mix(albedo, mix(vec3(grey), albedo, 0.45), fade);
  albedo = mix(albedo, uWilted * (0.75 + 0.5 * vSeed), brown);

  float ndl = dot(n, uSunDir);
  // Luz envolvente: un pétalo no tiene un terminador duro.
  float direct = clamp(ndl * 0.7 + 0.3, 0.0, 1.0);
  // Trasluz: el sol atraviesa la corola.
  float through = clamp(-ndl, 0.0, 1.0) * uTranslucency * (1.0 - 0.6 * brown);
  vec3 ambient = mix(uBounce, uSky, n.y * 0.5 + 0.5);

  vec3 color = albedo * (uSun * direct * vLight + ambient);
  color += albedo * albedo * uSun * through * vLight * 1.6;

  // Borde apenas más claro: sugiere el espesor aterciopelado del pétalo.
  float rim = pow(1.0 - abs(dot(n, normalize(vView))), 3.0);
  color += albedo * uSky * rim * 0.25;

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const shadowVertex = /* glsl */ `
attribute vec3 aPos;
attribute vec4 aMisc;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uLife;
varying vec2 vUv;
varying float vAlpha;
${sunlightGlsl}
void main() {
  float h = max(aPos.y, 0.0);
  // La sombra cae donde la proyecta el sol y se difumina con la altura.
  vec2 base = aPos.xz - uSunDir.xz / max(uSunDir.y, 0.2) * h;
  float radius = aMisc.x * (0.75 + 2.2 * min(h, 2.0));
  float age = aMisc.z < 0.0 ? 0.0 : clamp((uTime - aMisc.z) / uLife, 0.0, 1.0);
  vAlpha = aMisc.x > 0.0 ? 0.5 / (1.0 + 14.0 * h * h) * (1.0 - smoothstep(0.75, 0.95, age)) : 0.0;
  // A la sombra del árbol una flor casi no proyecta sombra propia.
  vAlpha *= 0.2 + 0.8 * sunlightQuick(vec3(base.x, 0.0, base.y));
  vUv = position.xz;
  vec3 world = vec3(base.x + position.x * radius, 0.002, base.y + position.z * radius);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const shadowFragment = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
void main() {
  float d = length(vUv);
  float a = vAlpha * smoothstep(1.0, 0.2, d);
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.12, 0.09, 0.12, a);
}`;

const linear = (hex: number) => new THREE.Color(hex);

/** Luz y color de una corola; los comparten las flores sueltas y las de la copa. */
export function flowerUniforms(art: Art, sun: Sun) {
  const f = art.flower;
  return {
    ...sun.uniforms,
    uLobe: { value: linear(f.lobe) },
    uLobeAlt: { value: linear(f.lobeAlt) },
    uTube: { value: linear(f.tube) },
    uThroat: { value: linear(f.throat) },
    uWilted: { value: linear(f.wilted) },
    uTranslucency: { value: f.translucency },
  };
}

/**
 * Dibuja las flores leyendo directamente los arreglos de la simulación.
 *
 * Las vivas (en el aire o recién caídas) usan la corola detallada y se envían
 * a la placa en cada cuadro. Las de la alfombra usan la corola simplificada y
 * solo se envían cuando entra una nueva: son muchas más y no se mueven.
 */
export class FlowerLayer {
  readonly object = new THREE.Group();
  private live: { geometries: THREE.InstancedBufferGeometry[]; attributes: THREE.InstancedBufferAttribute[] };
  private settled: { geometries: THREE.InstancedBufferGeometry[]; attributes: THREE.InstancedBufferAttribute[] };
  private carpetVersion = -1;
  private carpetHead = -1;

  constructor(private flowers: Flowers, private carpet: Carpet, art: Art, sun: Sun, time: { value: number }) {
    const life = { value: flowers.params.groundLife };
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: flowerFragment,
      side: THREE.DoubleSide,
      uniforms: { uTime: time, uLife: life, ...flowerUniforms(art, sun) },
    });
    const shadowMaterial = new THREE.ShaderMaterial({
      vertexShader: shadowVertex,
      fragmentShader: shadowFragment,
      uniforms: { ...sun.uniforms, uTime: time, uLife: life },
      transparent: true,
      depthWrite: false,
    });
    const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

    const build = (
      source: { pos: Float32Array; quat: Float32Array; misc: Float32Array },
      shape: THREE.BufferGeometry,
      usage: THREE.Usage,
    ) => {
      const aPos = new THREE.InstancedBufferAttribute(source.pos, 3);
      const aQuat = new THREE.InstancedBufferAttribute(source.quat, 4);
      const aMisc = new THREE.InstancedBufferAttribute(source.misc, 4);
      const attributes = [aPos, aQuat, aMisc];
      for (const a of attributes) a.setUsage(usage);
      const instanced = (g: THREE.BufferGeometry) => {
        const out = new THREE.InstancedBufferGeometry();
        out.index = g.index;
        for (const name of Object.keys(g.attributes)) out.setAttribute(name, g.attributes[name]);
        out.setAttribute('aPos', aPos);
        out.setAttribute('aQuat', aQuat);
        out.setAttribute('aMisc', aMisc);
        out.instanceCount = 0;
        return out;
      };
      const bells = instanced(shape);
      const shadows = instanced(disc);
      const shadowMesh = new THREE.Mesh(shadows, shadowMaterial);
      const flowerMesh = new THREE.Mesh(bells, material);
      shadowMesh.frustumCulled = flowerMesh.frustumCulled = false;
      shadowMesh.renderOrder = 1;
      flowerMesh.renderOrder = 2;
      this.object.add(shadowMesh, flowerMesh);
      return { geometries: [bells, shadows], attributes };
    };

    this.settled = build(carpet, createCanopyFlowerGeometry(), THREE.StaticDrawUsage);
    this.live = build(flowers, createFlowerGeometry(), THREE.DynamicDrawUsage);
  }

  update(): void {
    for (const g of this.live.geometries) g.instanceCount = this.flowers.count;
    for (const a of this.live.attributes) a.needsUpdate = true;

    const c = this.carpet;
    if (c.version === this.carpetVersion) return;
    for (const g of this.settled.geometries) g.instanceCount = c.count;
    // Solo viajan a la placa las entradas nuevas, salvo que el anillo haya dado la vuelta.
    const from = this.carpetHead + 1;
    const wrapped = this.carpetVersion < 0 || c.head < from;
    for (const a of this.settled.attributes) {
      a.clearUpdateRanges();
      if (!wrapped) a.addUpdateRange(from * a.itemSize, (c.head - from + 1) * a.itemSize);
      a.needsUpdate = true;
    }
    this.carpetVersion = c.version;
    this.carpetHead = c.head;
  }
}
