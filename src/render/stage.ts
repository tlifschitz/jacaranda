import * as THREE from 'three';
import type { World } from '../sim/world';
import type { Art } from '../art/direction';
import { FlowerLayer } from './flowerLayer';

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
uniform vec3 uNear;
uniform vec3 uFar;
varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float d = length(vWorld.xz - cameraPosition.xz);
  // Manchones de tierra y pasto seco, apenas insinuados.
  float n = 0.6 * noise(vWorld.xz * 0.7) + 0.3 * noise(vWorld.xz * 3.1) + 0.1 * noise(vWorld.xz * 23.0);
  vec3 c = uNear * (0.82 + 0.36 * n);
  c = mix(c, uFar, smoothstep(6.0, 45.0, d));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Compone la escena. Solo lee el estado del mundo; nunca lo modifica. */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private flowers: FlowerLayer;

  constructor(canvas: HTMLCanvasElement, private world: World, art: Art) {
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
        uniforms: { uNear: { value: new THREE.Color(b.ground) }, uFar: { value: new THREE.Color(b.groundFar) } },
      }),
    );
    sky.renderOrder = -1;

    this.flowers = new FlowerLayer(world.flowers, art, sunDir);
    this.scene.add(sky, ground, this.flowers.object);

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
    this.flowers.update(this.world.time);
    this.renderer.render(this.scene, this.camera);
  }
}
