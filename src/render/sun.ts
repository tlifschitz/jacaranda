import * as THREE from 'three';
import type { Art } from '../art/direction';

/**
 * Consulta de sombra para cualquier shader: cuánta luz de sol llega a un punto
 * del mundo, entre 0 y 1. Varias muestras alrededor dan la penumbra blanda de
 * una sombra que cae desde varios metros de altura.
 */
export const sunlightGlsl = /* glsl */ `
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
// Cada muestra ya viene interpolada por la placa: la luz cambia de a poco al
// moverse la sombra, sin saltos.
float sunlight(vec3 world, float radius, float spin) {
  vec4 s = uShadowMatrix * vec4(world, 1.0);
  vec3 c = s.xyz * 0.5 + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float cs = cos(spin), sn = sin(spin);
  mat2 rot = mat2(cs, sn, -sn, cs);
  float z = c.z - 0.003;
  float lit = 0.0;
  #define SUN_TAP(x, y) lit += texture(uShadowMap, vec3(c.xy + rot * vec2(x, y) * radius, z));
  SUN_TAP(-0.326, -0.406) SUN_TAP(-0.840, -0.074) SUN_TAP(-0.696, 0.457) SUN_TAP(-0.203, 0.621)
  SUN_TAP(0.962, -0.195) SUN_TAP(0.473, -0.480) SUN_TAP(0.519, 0.767) SUN_TAP(0.185, -0.893)
  return lit * 0.125;
}
/**
 * Para las flores sueltas: las mismas ocho muestras y el mismo radio que usa
 * el suelo, así una flor se oscurece junto con el pasto que tiene debajo y no
 * por su cuenta.
 */
float sunlightQuick(vec3 world) {
  return sunlight(world, 0.0065, 0.0);
}`;

export const depthFragment = /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`;

/**
 * El sol de la escena: dirección, color y la sombra que proyecta el árbol.
 * Los objetos que dan sombra se dibujan aparte, vistos desde el sol, con los
 * mismos shaders de movimiento: la sombra se mece con las ramas.
 */
export class Sun {
  readonly dir: THREE.Vector3;
  readonly uniforms: Record<string, { value: unknown }>;
  private target: THREE.WebGLRenderTarget;
  private camera: THREE.OrthographicCamera;
  private casters = new THREE.Scene();
  private frame = 0;
  /** Cada cuántos cuadros se vuelve a dibujar la sombra. */
  every = 1;

  constructor(art: Art) {
    const s = art.sun;
    this.dir = new THREE.Vector3(
      Math.cos(s.elevation) * Math.cos(s.azimuth),
      Math.sin(s.elevation),
      Math.cos(s.elevation) * Math.sin(s.azimuth),
    );

    const size = 2048;
    this.target = new THREE.WebGLRenderTarget(size, size);
    this.target.depthTexture = new THREE.DepthTexture(size, size);
    this.target.depthTexture.minFilter = THREE.LinearFilter;
    this.target.depthTexture.magFilter = THREE.LinearFilter;
    this.target.depthTexture.compareFunction = THREE.LessEqualCompare;

    const center = new THREE.Vector3(0, 3.5, 0);
    const half = 7.5;
    // Con el sol bajo las sombras son largas: hay que mirar más lejos para alcanzarlas.
    this.camera = new THREE.OrthographicCamera(-half, half, half, -half, 1, s.elevation < 0.5 ? 75 : 45);
    this.camera.position.copy(center).addScaledVector(this.dir, 22);
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld();
    const matrix = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);

    const color = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);
    this.uniforms = {
      uSunDir: { value: this.dir },
      uSun: { value: color(s.color, s.intensity) },
      uSky: { value: color(art.sky.color, art.sky.intensity) },
      uBounce: { value: color(art.bounce.color, art.bounce.intensity) },
      uShadowMap: { value: this.target.depthTexture },
      uShadowMatrix: { value: matrix },
    };
  }

  /** Registra algo que da sombra. El material debe ser su variante de profundidad. */
  addCaster(geometry: THREE.BufferGeometry, material: THREE.Material, matrix?: THREE.Matrix4): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    if (matrix) mesh.applyMatrix4(matrix);
    this.casters.add(mesh);
  }

  /** Quita todo lo que daba sombra. */
  clearCasters(): void {
    this.casters.clear();
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (this.frame++ % this.every) return;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.casters, this.camera);
    renderer.setRenderTarget(null);
  }
}
