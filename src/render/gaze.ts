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
      if (e.pointerType !== 'mouse') home();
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
