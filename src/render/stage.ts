import { groundGlsl, heightAt, pathCenter } from '../sim/ground';
import * as THREE from 'three';
import type { World } from '../sim/world';
import type { Art } from '../art/direction';
import type { Tree } from '../sim/tree';
import { castViewerShadow, createBench } from './bench';
import { FlowerLayer } from './flowerLayer';
import { createGrove } from './grove';
import { Rays } from './rays';
import { Gaze } from './gaze';
import { createGrass } from './grassLayer';
import { Sun, sunlightGlsl } from './sun';
import { TreeLayer } from './treeLayer';

const backdropVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// El suelo toma su altura del relieve, vértice por vértice.
const groundVertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
${groundGlsl}
void main() {
  vec2 p = position.xz;
  float here = groundHeight(p);
  vWorld = vec3(p.x, here, p.y);
  // La pendiente se calcula acá y se interpola: por píxel sale caro.
  float e = 0.2;
  vNormal = normalize(vec3(here - groundHeight(p + vec2(e, 0.0)), e, here - groundHeight(p + vec2(0.0, e))));
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

/** Una grilla que cubre el parque, fina cerca del árbol y cada vez más abierta hacia afuera. */
function groundGrid(half: number, steps: number): THREE.BufferGeometry {
  const at = (i: number) => {
    const u = (i / steps) * 2 - 1;
    return half * u * u * u;
  };
  const positions = new Float32Array((steps + 1) * (steps + 1) * 3);
  const index = new Uint32Array(steps * steps * 6);
  for (let j = 0, k = 0; j <= steps; j++) {
    for (let i = 0; i <= steps; i++, k += 3) {
      positions[k] = at(i);
      positions[k + 2] = at(j);
    }
  }
  for (let j = 0, k = 0; j < steps; j++) {
    for (let i = 0; i < steps; i++, k += 6) {
      const a = j * (steps + 1) + i, b = a + 1, c = a + steps + 1, d = c + 1;
      index.set([a, c, b, b, c, d], k);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

export interface StageOptions {
  /** Mirar sentado en el banco en vez de parado frente al árbol. */
  seated?: boolean;
  /** Que quien mira proyecte su sombra en el suelo. */
  ownShadow?: boolean;
}

/**
 * Cielo y lejanía, pintados: el resto del parque no se modela, se sugiere.
 * Tres hileras de árboles a distintas distancias, cada árbol con su copa, su
 * altura y su lado al sol; alguno es un jacarandá. Detrás, unos pocos
 * edificios lavados por el aire.
 */
const skyFragment = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform float uDisc;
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
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}

/**
 * Una hilera de árboles. n: cuántos entran por radián; base y height: hasta
 * dónde llegan las copas; gaps: qué fracción de lugares queda vacía.
 * Devuelve (cobertura, luz, violeta).
 */
vec3 treeRow(float az, float el, float n, float base, float height, float seed, float gaps) {
  float cell = floor(az * n);
  float cover = 0.0, light = 0.5, violet = 0.0;
  for (int k = -1; k <= 1; k++) {
    float c = cell + float(k);
    float r1 = hash(c + seed), r2 = hash(c * 1.7 + seed + 3.1), r3 = hash(c * 2.3 + seed + 9.0);
    float cx = (c + 0.5 + (r1 - 0.5) * 0.9) / n;
    float top = base + height * (0.4 + 0.6 * r2);
    // Copas más anchas que altas, y no todos los lugares tienen árbol.
    float rx = (0.75 + 0.7 * r3) / n;
    float ry = min(top * 0.45, rx * 0.85);
    if (hash(c * 5.3 + seed + 1.0) < gaps) continue;
    vec2 d = vec2((az - cx) / rx, (el - (top - ry)) / ry);
    // Copa: una elipse de borde irregular, hecha de manchones de hojas.
    float inside = 1.0 - dot(d, d) + 0.5 * (noise2(vec2(az * n * 6.0 + seed, el * n * 6.0)) - 0.5);
    if (inside > cover) {
      cover = inside;
      // El sol viene de la izquierda y de arriba.
      light = clamp(0.5 + 0.35 * (d.y - d.x), 0.0, 1.0);
      violet = step(0.84, hash(c * 3.1 + seed + 5.0));
    }
  }
  // Debajo de las copas, la masa continua de troncos y sombra.
  float under = smoothstep(base * 0.75, base * 0.55, el + 0.006 * noise(az * n * 2.0 + seed));
  if (under > 0.0 && cover <= 0.0) light = 0.15;
  return vec3(max(smoothstep(0.0, 0.12, cover), under), light, violet);
}

void main() {
  vec3 dir = normalize(vWorld - cameraPosition);
  float el = asin(clamp(dir.y, -1.0, 1.0));
  float az = atan(dir.z, dir.x);

  vec3 c = mix(uHorizon, uTop, smoothstep(0.0, 0.6, dir.y));
  float toSun = max(dot(dir, uSunDir), 0.0);
  c += uGlow * (0.22 * pow(toSun, 6.0) + 0.1 * pow(toSun, 2.0)) * (1.0 + 0.6 * uDisc);
  // El sol mismo, cuando está bajo y a la vista.
  c += uDisc * uGlow * (2.0 * smoothstep(0.9993, 0.9997, toSun) + 0.45 * pow(toSun, 90.0));
  // Cuánta luz directa sale de este punto del cielo: de ahí nacen los rayos.
  float shine = uDisc * clamp(pow(toSun, 220.0) + 0.4 * pow(toSun, 20.0), 0.0, 1.0);

  if (el < 0.13) {
    // Ciudad: unos pocos bloques, solo en parte del horizonte.
    float cell = floor(az * 55.0);
    float there = step(0.55, noise(az * 2.1 + 3.0)) * step(0.45, hash(cell));
    float tower = there * (0.03 + 0.05 * hash(cell + 17.0));
    c = mix(c, mix(uCity, uHorizon, 0.45), step(el, tower) * 0.85);

    // De lejos a cerca: cada hilera tapa a la anterior y tiene menos aire por delante.
    for (int layer = 0; layer < 3; layer++) {
      float f = float(layer) / 2.0;
      vec3 t = treeRow(az, el, mix(80.0, 26.0, f), mix(0.018, 0.026, f), mix(0.03, 0.075, f), 13.0 + 31.0 * float(layer), 0.45 * f);
      vec3 leaf = mix(uTrees, uJacaranda, t.z * step(0.5, f + 0.01) * 0.7);
      // Lado al sol claro, lado opuesto en sombra.
      leaf *= 0.45 + 1.1 * t.y;
      leaf *= 0.85 + 0.3 * noise2(vec2(az * 400.0, el * 400.0) * mix(1.0, 0.4, f));
      // Cuanto más lejos, más aire: más claro y más azul.
      leaf = mix(uTreesFar, leaf, mix(0.15, 0.62, f));
      c = mix(c, leaf, t.x);
      shine *= 1.0 - t.x;
    }
  }

  // El canal alfa guarda lo opuesto del brillo: todo lo que tapa al sol escribe 1.
  gl_FragColor = vec4(c, 1.0 - shine);
  #include <colorspace_fragment>
}`;

const groundFragment = /* glsl */ `
uniform vec3 uGrass;
uniform vec3 uGrassLight;
uniform vec3 uDirt;
uniform vec3 uFar;
uniform vec3 uPath;
uniform vec3 uLake;
uniform vec3 uSunDir;
uniform vec3 uSun;
uniform vec3 uSky;
uniform sampler2D uStain;
uniform vec3 uStainArea;
uniform vec3 uPetals;
varying vec3 vWorld;
varying vec3 vNormal;
${sunlightGlsl}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
${groundGlsl}
void main() {
  vec2 p = vWorld.xz;
  float d = length(p - cameraPosition.xz);
  float detail = 1.0 - smoothstep(4.0, 30.0, d);
  float fine = noise(p * 9.0) * 0.6 + noise(p * 37.0) * 0.4;
  // El borde entre pasto y tierra es irregular, no una curva de nivel.
  float cover = smoothstep(0.06, 0.42, groundRoughness(p) + (fine - 0.5) * 0.5 * detail + 0.25 * (noise(p * 1.7) - 0.5));
  vec3 grass = mix(uGrass, uGrassLight, noise(p * 0.8) * 0.6 + fine * 0.4 * detail);
  // Briznas: variación fina de luz, solo de cerca.
  grass *= 0.85 + 0.3 * noise(vec2(p.x * 60.0, p.y * 14.0)) * detail;
  vec3 dirt = uDirt * (0.88 + 0.24 * fine);
  vec3 c = mix(dirt, grass, cover);
  // Sendero de piedritas, con el borde comido por el pasto.
  float onPath = smoothstep(0.25, 0.75, groundPath(p) + (fine - 0.5) * 0.5 * detail);
  // Cada piedrita tiene su tono; de lejos se funden en un gris parejo.
  float near = 1.0 - smoothstep(2.0, 14.0, d);
  float pebble = noise(p * 85.0) * 0.6 + noise(p * 31.0) * 0.4;
  vec3 gravel = uPath * (0.74 + 0.52 * mix(0.5, pebble, near));
  // Algunas más claras y algunas más pardas, como manchas redondeadas.
  gravel = mix(gravel, uPath * vec3(1.2, 1.17, 1.12), near * smoothstep(0.66, 0.74, noise(p * 52.0 + 17.0)) * 0.7);
  gravel = mix(gravel, uDirt * 0.75, near * smoothstep(0.7, 0.78, noise(p * 43.0 + 61.0)) * 0.6);
  // Entre piedra y piedra, sombra.
  gravel *= 1.0 - 0.22 * near * smoothstep(0.42, 0.3, noise(p * 120.0 + 5.0));
  c = mix(c, gravel, onPath);
  // Los otros jacarandás: su alfombra violeta, despareja, y su sombra.
  vec2 stain = texture2D(uStain, (p - uStainArea.xy) / uStainArea.z).rg;
  float fallen = stain.r * smoothstep(0.12, 0.6, stain.r + 0.5 * (noise(p * 0.7) - 0.5) + 0.3 * (noise(p * 2.9) - 0.5));
  // De lejos es un tinte; a media distancia se distinguen las flores sueltas,
  // apretadas bajo la copa y cada vez más ralas hacia afuera.
  float loose = 1.0 - smoothstep(16.0, 50.0, d);
  float grain = 0.55 * noise(p * 12.0) + 0.45 * noise(p * 29.0);
  float open = mix(0.86, 0.3, stain.r);
  float dots = smoothstep(open, open + 0.1, grain) * smoothstep(0.02, 0.12, stain.r);
  vec3 petal = uPetals * (0.82 + 0.36 * noise(p * 21.0 + 3.0));
  c = mix(c, petal, mix(0.9 * fallen, 0.95 * dots, loose));
  // Sol moteado por la copa; el cielo llena las sombras.
  float sun = sunlight(vWorld, 0.0065, hash(p * 91.0) * 6.28);
  sun *= 1.0 - 0.8 * stain.g * (0.75 + 0.25 * noise(p * 1.1));
  // Las lomas se leen por la luz: la ladera que mira al sol recibe más.
  c *= uSun * max(dot(normalize(vNormal), uSunDir), 0.0) * sun + uSky;
  c = mix(c, uFar, smoothstep(12.0, 90.0, d));
  // El lago, a lo lejos y a la izquierda: una franja que refleja el cielo.
  vec2 l = (p - vec2(-50.0, -95.0)) / vec2(85.0, 32.0);
  float lake = smoothstep(1.0, 0.8, dot(l, l) + 0.15 * noise(p * 0.05));
  c = mix(c, uLake * (0.96 + 0.08 * noise(vec2(p.x * 0.4, p.y * 3.0))), lake);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Compone la escena. Solo lee el estado del mundo; nunca lo modifica. */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private flowers: FlowerLayer;
  private tree: TreeLayer;
  private sun: Sun;
  private gaze: Gaze;
  /** Campo vertical de la vista elegida, con la pantalla apaisada. */
  private fov = 50;
  /** Tiempo de la simulación, compartido por todos los shaders. */
  private time = { value: 0 };
  /** Rayos de sol en el aire; solo existe cuando la luz los pide. */
  private rays: Rays | null = null;

  constructor(canvas: HTMLCanvasElement, private world: World, tree: Tree, art: Art, options: StageOptions = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const cam = art.camera;
    this.fov = options.seated ? cam.seated.fov : cam.fov;
    this.camera = new THREE.PerspectiveCamera(this.fov, 1, 0.05, 400);
    const sun = new Sun(art);
    this.sun = sun;

    // Desde dónde se mira: de pie frente al árbol o sentado en el banco.
    const eye = new THREE.Vector3(...cam.position);
    const target = new THREE.Vector3(...cam.target);
    let body = Math.atan2(target.x - eye.x, target.z - eye.z);
    if (options.seated) {
      const [along, height, forward] = cam.seated.seat;
      eye.set(along, height, forward).applyAxisAngle(new THREE.Vector3(0, 1, 0), art.bench.heading);
      eye.add(new THREE.Vector3(...art.bench.position));
      // El punto al que mira también se da respecto del banco: gira con él.
      target.set(...cam.seated.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), art.bench.heading);
      target.add(new THREE.Vector3(...art.bench.position));
      body = art.bench.heading;
    }
    // Quien mira está parado, o sentado, sobre el terreno.
    const lift = heightAt(eye.x, eye.z);
    eye.y += lift;
    target.y += lift;
    this.gaze = new Gaze(this.camera, art, canvas, eye, target, options.seated ? cam.seated.up : cam.gaze.up);
    if (options.ownShadow) castViewerShadow(sun, eye, body, !!options.seated);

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
          uDisc: { value: art.sun.disc },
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
      groundGrid(300, 300),
      new THREE.ShaderMaterial({
        vertexShader: groundVertex,
        fragmentShader: groundFragment,
        uniforms: {
          uGrass: { value: new THREE.Color(art.ground.grass) },
          uGrassLight: { value: new THREE.Color(art.ground.grassLight) },
          uDirt: { value: new THREE.Color(art.ground.dirt) },
          uFar: { value: new THREE.Color(art.ground.far) },
          uPath: { value: new THREE.Color(art.ground.path) },
          uLake: { value: new THREE.Color(art.ground.lake) },
          uStain: { value: null as THREE.Texture | null },
          uStainArea: { value: new THREE.Vector3(0, 0, 1) },
          uPetals: { value: new THREE.Color(art.grove.petals) },
          ...sun.uniforms,
        },
      }),
    );
    // El cielo se dibuja al final: lo que queda tapado por el árbol o el suelo no se calcula.
    sky.renderOrder = 10;

    this.flowers = new FlowerLayer(world.flowers, world.carpet, art, sun, this.time, eye);
    const treeLayer = (this.tree = new TreeLayer(tree, world.canopy, art, sun, world.params.wind, this.time));
    const grass = createGrass(art, sun, world.params.wind, this.time);
    this.scene.add(sky, ground, grass, treeLayer.object, createBench(art, sun), this.flowers.object);

    // Los otros jacarandás: fotos de árboles distintos del protagonista.
    this.time.value = world.time;
    const grove = createGrove(this.renderer, art, world.params.canopy, world.params.wind, eye, this.time);
    ground.material.uniforms.uStain.value = grove.stain;
    ground.material.uniforms.uStainArea.value = grove.area;
    this.scene.add(grove.object);

    // Más bancos a lo largo del sendero, a uno y otro lado, mirándolo.
    for (const [z, side] of art.bench.others) {
      const slope = pathCenter(z + 0.5) - pathCenter(z - 0.5);
      const n = Math.hypot(1, slope);
      // A un costado del eje, medido a través del sendero.
      const x = pathCenter(z) + (side * 1.5) / n, bz = z - (side * 1.5 * slope) / n;
      this.scene.add(createBench(art, sun, { x, z: bz, heading: Math.atan2(-side / n, (side * slope) / n) }));
    }

    if (art.sun.rays > 0) this.rays = new Rays(art, sun.dir);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  private resize(): void {
    // El tamaño es el del lienzo en pantalla, que no siempre es el de la ventana.
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Con la pantalla parada el campo se abre hacia arriba y abajo, para que a
    // lo ancho no quede una rendija.
    const half = Math.tan((this.fov * Math.PI) / 360);
    this.camera.fov = w < h ? Math.min(80, (Math.atan(half * Math.min(h / w, 1.6)) * 360) / Math.PI) : this.fov;
    this.camera.updateProjectionMatrix();
    this.rays?.resize(this.renderer);
  }

  /** En un teléfono, deja que el movimiento del aparato guíe la mirada. Llamar desde un toque. */
  enableMotion(): void {
    void this.gaze.enableMotion();
  }

  /** elapsed: segundos reales desde el cuadro anterior. */
  render(elapsed = 0): void {
    this.gaze.update(Math.min(elapsed, 0.1));
    this.time.value = this.world.time;
    this.tree.update();
    this.flowers.update();
    this.sun.render(this.renderer);
    if (this.rays) this.rays.render(this.renderer, this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);
  }
}
