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
  /** Hacia dónde apunta el teléfono, ya llevado a la escena; null mientras no se sepa. */
  private phone: THREE.Quaternion | null = null;
  private heading = new THREE.Quaternion();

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
   * En un teléfono la mirada es el teléfono: se mira hacia donde apunta, como
   * por una ventana. Girarlo de costado no tuerce la escena: el árbol sigue
   * vertical y el horizonte, horizontal. Hay que llamarla desde un toque,
   * porque algunos teléfonos piden permiso para leer el movimiento y solo lo
   * aceptan así.
   */
  async enableMotion(): Promise<void> {
    if (this.motion || typeof DeviceOrientationEvent === 'undefined') return;
    this.motion = true;
    const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
    try {
      if (ask && (await ask()) !== 'granted') {
        this.motion = false;
        return;
      }
    } catch {
      this.motion = false;
      return;
    }
    const rad = Math.PI / 180;
    const euler = new THREE.Euler();
    const device = new THREE.Quaternion();
    // El teléfono mira por su dorso, no por arriba.
    const lens = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
    const screen = new THREE.Quaternion();
    const zAxis = new THREE.Vector3(0, 0, 1), yAxis = new THREE.Vector3(0, 1, 0);
    const forward = new THREE.Vector3();
    window.addEventListener('deviceorientation', (e) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      // Cómo está girada la pantalla respecto del aparato: vertical u horizontal.
      const turned = (window.screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0) * rad;
      euler.set(e.beta * rad, e.alpha * rad, -e.gamma * rad, 'YXZ');
      device.setFromEuler(euler).multiply(lens).multiply(screen.setFromAxisAngle(zAxis, -turned));
      if (!this.phone) {
        // Hacia donde apunte al empezar queda el árbol.
        forward.set(0, 0, -1).applyQuaternion(device);
        this.heading.setFromAxisAngle(yAxis, Math.atan2(forward.x, -forward.z) - this.baseYaw);
        this.phone = new THREE.Quaternion().copy(this.heading).multiply(device);
        this.camera.quaternion.copy(this.phone);
      }
      this.phone.copy(this.heading).multiply(device);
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

    if (this.phone) {
      // Sigue al teléfono con un retraso mínimo, que le quita el temblor de la mano.
      p.copy(this.basePos);
      p.y += sway * g.breath * Math.sin(1.05 * t);
      this.camera.quaternion.slerp(this.phone, 1 - Math.exp(-dt / 0.08));
      return;
    }

    const cp = Math.cos(pitch);
    this.look.set(p.x + Math.sin(yaw) * cp, p.y + Math.sin(pitch), p.z - Math.cos(yaw) * cp);
    this.camera.lookAt(this.look);
  }
}
