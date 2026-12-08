import * as THREE from 'three';
import type { World } from '../sim/world';
import type { Art } from '../art/direction';
import type { Tree } from '../sim/tree';
import { FlowerLayer } from './flowerLayer';
import { TreeLayer } from './treeLayer';

const backdropVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const skyFragment = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
varying vec3 vWorld;
void main() {
  float h = normalize(vWorld - cameraPosition).y;
  gl_FragColor = vec4(mix(uHorizon, uTop, smoothstep(0.0, 0.55, h)), 1.0);
  #include <colorspace_fragment>
}`;

const groundFragment = /* glsl */ `
uniform vec3 uGrass;
uniform vec3 uGrassLight;
uniform vec3 uDirt;
uniform vec3 uFar;
varying vec3 vWorld;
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
  c = mix(c, uFar, smoothstep(8.0, 60.0, d));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Compone la escena. Solo lee el estado del mundo; nunca lo modifica. */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private flowers: FlowerLayer;
  /** Tiempo de la simulación, compartido por todos los shaders. */
  private time = { value: 0 };

  constructor(canvas: HTMLCanvasElement, private world: World, tree: Tree, art: Art) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const cam = art.camera;
    this.camera = new THREE.PerspectiveCamera(cam.fov, 1, 0.05, 400);
    this.camera.position.set(...cam.position);
    this.camera.lookAt(...cam.target);

    const s = art.sun;
    const sunDir = new THREE.Vector3(
      Math.cos(s.elevation) * Math.cos(s.azimuth),
      Math.sin(s.elevation),
      Math.cos(s.elevation) * Math.sin(s.azimuth),
    );

    const b = art.backdrop;
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 24, 12),
      new THREE.ShaderMaterial({
        vertexShader: backdropVertex,
        fragmentShader: skyFragment,
        uniforms: { uTop: { value: new THREE.Color(b.top) }, uHorizon: { value: new THREE.Color(b.horizon) } },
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
        },
      }),
    );
    sky.renderOrder = -1;

    this.flowers = new FlowerLayer(world.flowers, art, sunDir, this.time);
    const treeLayer = new TreeLayer(tree, art, sunDir, world.params.wind, this.time);
    this.scene.add(sky, ground, treeLayer.object, this.flowers.object);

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

  render(): void {
    this.time.value = this.world.time;
    this.flowers.update();
    this.renderer.render(this.scene, this.camera);
  }
}
