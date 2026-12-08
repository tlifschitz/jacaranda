import * as THREE from 'three';
import type { Art } from '../art/direction';

/**
 * La mirada de quien se detuvo a observar.
 *
 * El puntero no maneja una cámara: inclina apenas la cabeza. La mirada lo
 * sigue con retraso y sin brusquedad, y el punto de vista se corre unos
 * centímetros, lo justo para que lo cercano se mueva distinto de lo lejano.
 * Cuando el puntero se va o se queda quieto, la mirada vuelve sola al frente.
 * Aun sin tocar nada, hay un vaivén mínimo: nadie está del todo inmóvil.
 */
export class Gaze {
  private basePos = new THREE.Vector3();
  private baseYaw: number;
  private basePitch: number;
  private right = new THREE.Vector3();
  // Hacia dónde quiere mirar, y dos etapas de suavizado para llegar sin tirones.
  private want = new THREE.Vector2();
  private mid = new THREE.Vector2();
  private now = new THREE.Vector2();
  private clock = 0;
  private still: boolean;
  private look = new THREE.Vector3();
  private motion = false;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private art: Art,
    element: HTMLElement,
    position: THREE.Vector3,
    target: THREE.Vector3,
    private up = art.camera.gaze.up,
  ) {
    this.basePos.copy(position);
    const d = target.clone().sub(this.basePos).normalize();
    this.baseYaw = Math.atan2(d.x, -d.z);
    this.basePitch = Math.asin(d.y);
    this.right.set(Math.cos(this.baseYaw), 0, Math.sin(this.baseYaw));
    this.still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let idle = 0;
    const home = () => this.want.set(0, 0);
    window.addEventListener('pointermove', (e) => {
      // Con el teléfono guiando la mirada, el dedo no la mueve.
      if (this.motion && e.pointerType !== 'mouse') return;
      this.want.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
      // El cursor estorba la contemplación: se esconde cuando deja de moverse.
      element.style.cursor = '';
      clearTimeout(idle);
      idle = window.setTimeout(() => (element.style.cursor = 'none'), 2500);
    });
    document.documentElement.addEventListener('pointerleave', home);
    window.addEventListener('blur', home);
    window.addEventListener('pointerup', (e) => {
      // En pantallas táctiles, al levantar el dedo la mirada vuelve al frente.
      if (e.pointerType !== 'mouse' && !this.motion) home();
    });
  }

  /**
   * En un teléfono la mirada sigue al aparato: girarlo o inclinarlo es girar o
   * inclinar la cabeza. Hay que llamarla desde un toque, porque algunos
   * teléfonos piden permiso para leer el movimiento y solo lo aceptan así.
   */
  async enableMotion(): Promise<void> {
    if (this.motion || typeof DeviceOrientationEvent === 'undefined') return;
    this.motion = true;
    const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
    try {
      if (ask && (await ask()) !== 'granted') return;
    } catch {
      this.motion = false;
      return;
    }
    const rad = Math.PI / 180;
    // Hacia dónde apunta el dorso del teléfono: altura sobre el horizonte y rumbo.
    let height0 = 0, heading0 = 0, started = false;
    window.addEventListener('deviceorientation', (e) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      const a = e.alpha * rad, b = e.beta * rad, c = e.gamma * rad;
      const x = -(Math.cos(c) * Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.sin(c));
      const y = -(Math.sin(a) * Math.sin(c) - Math.cos(a) * Math.cos(c) * Math.sin(b));
      const height = Math.asin(Math.max(-1, Math.min(1, -Math.cos(b) * Math.cos(c))));
      const heading = Math.atan2(x, y);
      if (!started) {
        // Como esté sostenido al empezar es "mirar al frente".
        height0 = height;
        heading0 = heading;
        started = true;
      }
      let turn = heading - heading0;
      turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
      const reach = this.art.camera.gaze.tilt;
      this.want.set(Math.max(-1, Math.min(1, turn / reach)), Math.max(-1, Math.min(1, (height - height0) / reach)));
      // El "frente" se acomoda muy de a poco a la postura de quien mira.
      height0 += (height - height0) * 0.0005;
      heading0 += turn * 0.0005;
    });
  }

  update(dt: number): void {
    const g = this.art.camera.gaze;
    const k = 1 - Math.exp(-dt / g.lag);
    this.mid.lerp(this.want, k);
    this.now.lerp(this.mid, k);
    this.clock += dt;
    const t = this.clock;

    const sway = this.still ? 0 : 1;
    const x = this.now.x;
    // Cerca del centro la mirada casi no se mueve; hay que ir hacia el borde
    // para levantar la vista hasta la copa o bajarla hasta el suelo.
    const raw = this.now.y;
    const y = raw * (g.ease + (1 - g.ease) * raw * raw);
    const yaw = this.baseYaw + x * g.yaw + sway * g.drift * (Math.sin(0.19 * t) + 0.5 * Math.sin(0.43 * t + 1.3));
    // Mirar hacia la copa cuesta menos que mirar al piso.
    const tilt = this.basePitch + y * (y > 0 ? this.up : g.down) + sway * g.drift * 0.6 * Math.sin(0.27 * t + 0.7);
    const pitch = Math.min(1.4, Math.max(-1.4, tilt));

    const p = this.camera.position;
    p.copy(this.basePos).addScaledVector(this.right, x * g.shift);
    p.y += raw * g.shift * 0.4 + sway * g.breath * Math.sin(1.05 * t);

    const cp = Math.cos(pitch);
    this.look.set(p.x + Math.sin(yaw) * cp, p.y + Math.sin(pitch), p.z - Math.cos(yaw) * cp);
    this.camera.lookAt(this.look);
  }
}
