import * as THREE from 'three';
import type { World } from '../sim/world';
import type { Art } from '../art/direction';
import type { Tree } from '../sim/tree';
import { createBench } from './bench';
import { FlowerLayer } from './flowerLayer';
import { Gaze } from './gaze';
import { Sun, sunlightGlsl } from './sun';
import { TreeLayer } from './treeLayer';

const backdropVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/**
 * Cielo y lejanía, pintados: el resto del parque no se modela, se sugiere.
 * Dos franjas de arboleda con algún jacarandá entre los verdes y, detrás,
 * unos pocos edificios lavados por el aire.
 */
const skyFragment = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uTrees;
uniform vec3 uTreesFar;
uniform vec3 uJacaranda;
uniform vec3 uCity;
uniform vec3 uSunDir;
varying vec3 vWorld;
float hash(float p) { return fract(sin(p * 127.1) * 43758.5453); }
float noise(float p) {
  float i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash(i), hash(i + 1.0), f);
}
float fbm(float p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.3 + 5.0) + 0.15 * noise(p * 5.9 + 11.0); }
void main() {
  vec3 dir = normalize(vWorld - cameraPosition);
  float el = asin(clamp(dir.y, -1.0, 1.0));
  float az = atan(dir.z, dir.x);

  vec3 c = mix(uHorizon, uTop, smoothstep(0.0, 0.6, dir.y));
  float toSun = max(dot(dir, uSunDir), 0.0);
  c += uGlow * (0.22 * pow(toSun, 6.0) + 0.1 * pow(toSun, 2.0));

  // Ciudad: unos pocos bloques, solo en parte del horizonte.
  float cell = floor(az * 55.0);
  float there = step(0.55, noise(az * 2.1 + 3.0)) * step(0.45, hash(cell));
  float tower = there * (0.012 + 0.04 * hash(cell + 17.0));
  c = mix(c, mix(uCity, uHorizon, 0.45), step(el, tower) * 0.85);

  // Arboleda lejana, azulada por la distancia.
  float far = 0.03 + 0.03 * fbm(az * 19.0) + 0.012 * sqrt(abs(sin(az * 83.0)));
  c = mix(c, uTreesFar, smoothstep(far, far - 0.006, el));

  // Arboleda cercana: copas redondeadas, alguna violeta.
  // Cada copa es un bulto redondeado; la altura del conjunto varía despacio.
  float bumps = sqrt(abs(sin(az * 37.0 + 3.0 * noise(az * 9.0)))) * (0.5 + 0.5 * noise(az * 29.0 + 2.0));
  float near = 0.035 + 0.05 * fbm(az * 8.0 + 40.0) + 0.028 * bumps;
  vec3 green = uTrees * (0.75 + 0.5 * noise(az * 23.0 + el * 60.0));
  // Las copas reciben el sol desde arriba.
  green = mix(green, green * 1.5 + uGlow * 0.06, smoothstep(near * 0.45, near, el));
  // Alguna copa entera es un jacarandá.
  float crown = floor((az * 37.0 + 3.0 * noise(az * 9.0)) / 3.14159);
  float violet = step(0.8, hash(crown)) * smoothstep(near * 0.35, near * 0.8, el);
  green = mix(green, uJacaranda, violet * 0.8);
  // Aire entre nosotros y la arboleda.
  green = mix(green, uHorizon, 0.28);
  c = mix(c, green, smoothstep(near, near - 0.005, el));

  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const groundFragment = /* glsl */ `
uniform vec3 uGrass;
uniform vec3 uGrassLight;
uniform vec3 uDirt;
uniform vec3 uFar;
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
varying vec3 vWorld;
${sunlightGlsl}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Misma expresión que roughnessAt en sim/ground.ts: donde hay pasto, las flores se frenan.
float roughness(vec2 p) {
  float a = sin(0.9 * p.x + 1.3 * p.y + 0.5) * sin(1.1 * p.y - 0.7 * p.x);
  float b = sin(2.3 * p.x - 1.9 * p.y + 2.1);
  float c = sin(5.1 * p.x + 4.3 * p.y);
  return clamp(0.5 + 0.5 * (0.5 * a + 0.3 * b + 0.2 * c) * 1.4, 0.0, 1.0);
}
void main() {
  vec2 p = vWorld.xz;
  float d = length(p - cameraPosition.xz);
  float detail = 1.0 - smoothstep(4.0, 30.0, d);
  float fine = noise(p * 9.0) * 0.6 + noise(p * 37.0) * 0.4;
  // El borde entre pasto y tierra es irregular, no una curva de nivel.
  float cover = smoothstep(0.06, 0.42, roughness(p) + (fine - 0.5) * 0.5 * detail + 0.25 * (noise(p * 1.7) - 0.5));
  vec3 grass = mix(uGrass, uGrassLight, noise(p * 0.8) * 0.6 + fine * 0.4 * detail);
  // Briznas: variación fina de luz, solo de cerca.
  grass *= 0.85 + 0.3 * noise(vec2(p.x * 60.0, p.y * 14.0)) * detail;
  vec3 dirt = uDirt * (0.88 + 0.24 * fine);
  vec3 c = mix(dirt, grass, cover);
  // Sol moteado por la copa; el cielo llena las sombras.
  float sun = sunlight(vWorld, 0.0065, hash(p * 91.0) * 6.28);
  c *= uSun * uSunDir.y * sun + uSky;
  c = mix(c, uFar, smoothstep(12.0, 90.0, d));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Compone la escena. Solo lee el estado del mundo; nunca lo modifica. */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private flowers: FlowerLayer;
  private sun: Sun;
  private gaze: Gaze;
  /** Tiempo de la simulación, compartido por todos los shaders. */
  private time = { value: 0 };

  constructor(canvas: HTMLCanvasElement, private world: World, tree: Tree, art: Art) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const cam = art.camera;
    this.camera = new THREE.PerspectiveCamera(cam.fov, 1, 0.05, 400);
    this.gaze = new Gaze(this.camera, art, canvas);

    const sun = new Sun(art);
    this.sun = sun;

    const b = art.backdrop;
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 24, 12),
      new THREE.ShaderMaterial({
        vertexShader: backdropVertex,
        fragmentShader: skyFragment,
        uniforms: {
          uTop: { value: new THREE.Color(b.top) },
          uHorizon: { value: new THREE.Color(b.horizon) },
          uGlow: { value: new THREE.Color(b.glow) },
          uTrees: { value: new THREE.Color(b.trees) },
          uTreesFar: { value: new THREE.Color(b.treesFar) },
          uJacaranda: { value: new THREE.Color(b.jacaranda) },
          uCity: { value: new THREE.Color(b.city) },
          uSunDir: sun.uniforms.uSunDir,
        },
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: backdropVertex,
        fragmentShader: groundFragment,
        uniforms: {
          uGrass: { value: new THREE.Color(art.ground.grass) },
          uGrassLight: { value: new THREE.Color(art.ground.grassLight) },
          uDirt: { value: new THREE.Color(art.ground.dirt) },
          uFar: { value: new THREE.Color(art.ground.far) },
          ...sun.uniforms,
        },
      }),
    );
    sky.renderOrder = -1;

    this.flowers = new FlowerLayer(world.flowers, world.carpet, art, sun, this.time);
    const treeLayer = new TreeLayer(tree, art, sun, world.params.wind, this.time);
    this.scene.add(sky, ground, treeLayer.object, createBench(art, sun), this.flowers.object);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** elapsed: segundos reales desde el cuadro anterior. */
  render(elapsed = 0): void {
    this.gaze.update(Math.min(elapsed, 0.1));
    this.time.value = this.world.time;
    this.flowers.update();
    this.sun.render(this.renderer);
    this.renderer.render(this.scene, this.camera);
  }
}
