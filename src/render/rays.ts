import * as THREE from 'three';
import type { Art } from '../art/direction';

/**
 * Rayos de sol en el aire.
 *
 * No se sigue la luz rayo por rayo: eso no entra en un cuadro. Se hace lo que
 * hace el ojo. La escena se dibuja aparte, anotando en cada píxel si deja ver
 * el sol o lo tapa; esa silueta, achicada, se estira desde el sol hacia afuera,
 * y lo que queda son haces claros entre las sombras de las ramas. Al final se
 * suman a la imagen.
 */

const quad = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** La silueta: 1 donde se ve el brillo del sol, 0 donde algo lo tapa. */
const maskFragment = /* glsl */ `
uniform sampler2D uScene;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  float a = texture2D(uScene, vUv + uTexel * vec2(-1.0, -1.0)).a + texture2D(uScene, vUv + uTexel * vec2(1.0, -1.0)).a
          + texture2D(uScene, vUv + uTexel * vec2(-1.0, 1.0)).a + texture2D(uScene, vUv + uTexel * vec2(1.0, 1.0)).a;
  gl_FragColor = vec4(vec3(1.0 - 0.25 * a), 1.0);
}`;

/** Estira la silueta desde el sol hacia afuera. */
const streakFragment = /* glsl */ `
uniform sampler2D uMask;
uniform vec2 uSun;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  const int N = 40;
  vec2 step = (uSun - vUv) * (0.92 / float(N));
  // Cada píxel arranca un poco corrido: los escalones se vuelven grano fino.
  vec2 uv = vUv + step * hash(gl_FragCoord.xy);
  float sum = 0.0, weight = 1.0, total = 0.0;
  for (int i = 0; i < N; i++) {
    sum += texture2D(uMask, uv).r * weight;
    total += weight;
    weight *= 0.965;
    uv += step;
  }
  gl_FragColor = vec4(vec3(sum / total), 1.0);
}`;

const joinFragment = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uStreaks;
uniform vec3 uColor;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uScene, vUv).rgb + uColor * uStrength * texture2D(uStreaks, vUv).r;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export class Rays {
  private scene: THREE.WebGLRenderTarget;
  private mask: THREE.WebGLRenderTarget;
  private streaks: THREE.WebGLRenderTarget;
  private screen = new THREE.Scene();
  private plate: THREE.Mesh;
  private flat = new THREE.Camera();
  private maskMaterial: THREE.ShaderMaterial;
  private streakMaterial: THREE.ShaderMaterial;
  private joinMaterial: THREE.ShaderMaterial;
  private size = new THREE.Vector2();
  private clip = new THREE.Vector4();
  private strength: number;

  constructor(art: Art, private sunDir: THREE.Vector3) {
    this.strength = art.sun.rays;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { samples: 4 });
    // Guardada como una foto común (sRGB), que es más liviana y no pierde los tonos oscuros.
    this.scene.texture.colorSpace = THREE.SRGBColorSpace;
    this.mask = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.streaks = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const material = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
      new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.maskMaterial = material(maskFragment, { uScene: { value: this.scene.texture }, uTexel: { value: new THREE.Vector2() } });
    this.streakMaterial = material(streakFragment, { uMask: { value: this.mask.texture }, uSun: { value: new THREE.Vector2() } });
    this.joinMaterial = material(joinFragment, {
      uScene: { value: this.scene.texture },
      uStreaks: { value: this.streaks.texture },
      uColor: { value: new THREE.Color(art.sun.color) },
      uStrength: { value: 0 },
    });
    this.plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.maskMaterial);
    this.plate.frustumCulled = false;
    this.screen.add(this.plate);
  }

  resize(renderer: THREE.WebGLRenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const w = this.size.x, h = this.size.y;
    this.scene.setSize(w, h);
    // Los rayos son blandos: alcanza con un cuarto del tamaño.
    const qw = Math.max(1, Math.round(w / 4)), qh = Math.max(1, Math.round(h / 4));
    this.mask.setSize(qw, qh);
    this.streaks.setSize(qw, qh);
    (this.maskMaterial.uniforms.uTexel.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);

    // Dónde cae el sol en la pantalla. Si queda a la espalda, no hay rayos.
    const c = this.clip.set(this.sunDir.x, this.sunDir.y, this.sunDir.z, 0);
    c.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    let strength = 0;
    if (c.w > 0) {
      const x = c.x / c.w, y = c.y / c.w;
      (this.streakMaterial.uniforms.uSun.value as THREE.Vector2).set(x * 0.5 + 0.5, y * 0.5 + 0.5);
      // Se apagan de a poco cuando el sol sale del cuadro.
      const off = Math.max(Math.abs(x), Math.abs(y));
      strength = this.strength * Math.min(1, Math.max(0, (2.2 - off) / 1.0));
    }
    this.joinMaterial.uniforms.uStrength.value = strength;

    if (strength > 0) {
      this.plate.material = this.maskMaterial;
      renderer.setRenderTarget(this.mask);
      renderer.render(this.screen, this.flat);
      this.plate.material = this.streakMaterial;
      renderer.setRenderTarget(this.streaks);
      renderer.render(this.screen, this.flat);
    }
    this.plate.material = this.joinMaterial;
    renderer.setRenderTarget(null);
    renderer.render(this.screen, this.flat);
  }
}
