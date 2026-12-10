import { Rng } from './rng';
import type { Carpet } from './carpet';
import { roughnessAt, surfaceAt } from './ground';
import { WindParams, groundWindBound, windAt } from './wind';

/**
 * Dinámica de las flores.
 *
 * Cada flor es un cuerpo rígido muy simplificado con forma de campana:
 *  - la resistencia del aire depende de la orientación (de punta o de costado),
 *    así que una flor inclinada deriva hacia un lado;
 *  - la boca abierta frena más que el tubo, y por eso la flor tiende a caer con
 *    la base hacia adelante, como un volante de bádminton;
 *  - el tubo es curvo y los lóbulos son desiguales: el eje de equilibrio no
 *    coincide con el eje de giro, y la flor cabecea y dibuja una hélice;
 *  - el aire que la atraviesa la hace girar sobre su eje.
 *
 * Ninguna trayectoria está animada: salen de estas reglas y de la variación
 * entre flores. Los coeficientes son estimaciones a ajustar contra video real.
 *
 * El estado vive en arreglos planos que el renderer lee directamente.
 */

export const enum FlowerState {
  Free = 0,
  Falling = 1,
  Settling = 2,
  Resting = 3,
  /** Apoyada, pero arrastrada por una ráfaga. */
  Sliding = 4,
}

export interface FlowerParams {
  gravity: number;
  /** Largo medio de la corola, m. */
  size: number;
  sizeJitter: number;
  /** Resistencia por unidad de masa (1/m) moviéndose a lo largo del eje. */
  dragAxial: number;
  /** Ídem, moviéndose de costado. */
  dragSide: number;
  dragJitter: number;
  /** Rigidez del par que alinea la flor con el flujo. */
  align: number;
  /** Amortiguación del cabeceo y del giro, proporcionales a la velocidad del aire. */
  tumbleDamping: number;
  spinDamping: number;
  /** Cuánto la hace girar el aire que la atraviesa. */
  spinDrive: number;
  /** Desvío máximo del eje de equilibrio respecto del eje geométrico, rad. */
  trimAngle: number;
  /** Altura del centro de la flor apoyada, m. */
  restHeight: number;
  restitution: number;
  /** Segundos que una flor permanece en el suelo: se marchita y al final se deshace. */
  groundLife: number;
  /** Segundos durante los que una flor caída sigue fresca: el viento puede moverla. Después se pega al piso. */
  freshTime: number;
  /** Viento a ras del suelo (m/s) que hace falta para mover una flor fresca sobre tierra lisa. */
  dragThreshold: number;
}

export const defaultFlowerParams: FlowerParams = {
  gravity: 9.81,
  size: 0.04,
  sizeJitter: 0.2,
  dragAxial: 2.3,
  dragSide: 3.6,
  dragJitter: 0.3,
  align: 34,
  tumbleDamping: 1.5,
  spinDamping: 1.6,
  spinDrive: 9,
  trimAngle: 0.6,
  restHeight: 0.008,
  restitution: 0.12,
  groundLife: 21600,
  freshTime: 150,
  dragThreshold: 0.4,
};

const SETTLE_TIME = 0.28;
export const REST_TILT = 0.31; // la campana apoyada queda con la boca algo levantada

export class Flowers {
  readonly capacity: number;
  count = 0;

  // Leídos por el renderer.
  readonly pos: Float32Array;
  readonly quat: Float32Array;
  /** x: tamaño (0 = libre), y: semilla [0,1), z: instante de caída al suelo (-1 si está en el aire), w: libre. */
  readonly misc: Float32Array;

  // Internos.
  readonly state: Uint8Array;
  private vel: Float32Array;
  private ang: Float32Array;
  private kAxial: Float32Array;
  private kSide: Float32Array;
  private spin: Float32Array;
  private stab: Float32Array;
  private trim: Float32Array;
  private phase: Float32Array;
  private settleT: Float32Array;
  private settleFrom: Float32Array;
  private settleTo: Float32Array;
  private grip: Float32Array;
  private free: number[] = [];
  private cursor = 0;
  /** Flores que una ráfaga está arrastrando ahora. */
  sliding = 0;

  private w = [0, 0, 0];
  /** Flores que tocaron el suelo en el último paso (para el sonido futuro). */
  landed = 0;

  constructor(
    capacity: number,
    public params: FlowerParams,
    private rng: Rng,
    private carpet: Carpet,
  ) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.quat = new Float32Array(capacity * 4);
    this.misc = new Float32Array(capacity * 4);
    this.state = new Uint8Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.ang = new Float32Array(capacity * 3);
    this.kAxial = new Float32Array(capacity);
    this.kSide = new Float32Array(capacity);
    this.spin = new Float32Array(capacity);
    this.stab = new Float32Array(capacity);
    this.trim = new Float32Array(capacity * 3);
    this.phase = new Float32Array(capacity * 3);
    this.settleT = new Float32Array(capacity);
    this.settleFrom = new Float32Array(capacity * 4);
    this.settleTo = new Float32Array(capacity * 4);
    this.grip = new Float32Array(capacity);
  }

  /** Desprende una flor en (x, y, z). Si no hay lugar, recicla la más vieja del suelo. */
  spawn(x: number, y: number, z: number, _t: number, vx = 0, vz = 0): void {
    const i = this.allocate();
    if (i < 0) return;
    const r = this.rng;
    const p = this.params;

    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = 0;
    this.vel[i * 3 + 2] = vz;

    // Orientación inicial al azar: en la panícula las flores apuntan a cualquier lado.
    let qx = r.gauss(), qy = r.gauss(), qz = r.gauss(), qw = r.gauss();
    const n = Math.hypot(qx, qy, qz, qw) || 1;
    qx /= n; qy /= n; qz /= n; qw /= n;
    this.quat[i * 4] = qx;
    this.quat[i * 4 + 1] = qy;
    this.quat[i * 4 + 2] = qz;
    this.quat[i * 4 + 3] = qw;

    this.ang[i * 3] = r.gauss() * 1.5;
    this.ang[i * 3 + 1] = r.gauss() * 1.5;
    this.ang[i * 3 + 2] = r.gauss() * 1.5;

    const size = p.size * (1 + p.sizeJitter * (r.next() * 2 - 1));
    // Las flores más chicas son más livianas en relación a su superficie: caen más lento.
    const k = (1 + p.dragJitter * (r.next() * 2 - 1)) * (p.size / size);
    this.kAxial[i] = p.dragAxial * k;
    this.kSide[i] = p.dragSide * k;

    // Giro: sentido y fuerza propios de cada flor; algunas casi no giran.
    const s = r.next() * 2 - 1;
    this.spin[i] = p.spinDrive * s * Math.abs(s);

    // Estabilidad propia: algunas se enderezan enseguida, otras siguen cabeceando.
    this.stab[i] = 0.25 + 1.1 * r.next() * r.next();

    const tilt = p.trimAngle * (0.15 + 0.85 * r.next() * r.next());
    const az = r.next() * Math.PI * 2;
    this.trim[i * 3] = Math.sin(tilt) * Math.cos(az);
    this.trim[i * 3 + 1] = Math.cos(tilt);
    this.trim[i * 3 + 2] = Math.sin(tilt) * Math.sin(az);

    this.phase[i * 3] = r.next() * 100;
    this.phase[i * 3 + 1] = r.next() * 100;
    this.phase[i * 3 + 2] = r.next() * 100;

    this.misc[i * 4] = size;
    this.misc[i * 4 + 1] = r.next();
    this.misc[i * 4 + 2] = -1;
    this.misc[i * 4 + 3] = 0;
    this.state[i] = FlowerState.Falling;
    this.grip[i] = 0.8 + 0.9 * r.next();
  }

  private allocate(): number {
    const reused = this.free.pop();
    if (reused !== undefined) return reused;
    if (this.count < this.capacity) return this.count++;
    // Sin lugar: la que lleva más tiempo apoyada pasa antes de hora a la
    // alfombra. Sigue en el piso, donde estaba; solo deja de poder deslizarse.
    let oldest = -1;
    let oldestT = Infinity;
    for (let i = 0; i < this.capacity; i++) {
      const landed = this.misc[i * 4 + 2];
      if (this.state[i] === FlowerState.Resting && landed < oldestT) {
        oldestT = landed;
        oldest = i;
      }
    }
    if (oldest >= 0) this.carpet.add(this.pos, this.quat, this.misc, oldest);
    return oldest;
  }

  private release(i: number): void {
    this.state[i] = FlowerState.Free;
    this.misc[i * 4] = 0;
    this.free.push(i);
  }

  /**
   * Las flores apoyadas duermen. En cada paso se revisa solo una parte: las que
   * dejaron de ser frescas pasan a la alfombra, y las que una ráfaga alcanza a mover
   * despiertan y se deslizan hasta que el viento afloja o el pasto las frena.
   */
  private wake(dt: number, t: number, wind: WindParams): void {
    const p = this.params;
    const w = this.w;
    // Cada flor se revisa unas dos veces por segundo.
    const n = Math.min(this.count, Math.ceil(this.count * dt * 2));
    // Por debajo de este viento ninguna flor puede moverse.
    const still = groundWindBound(wind, t) < p.dragThreshold * 0.8 * 0.75;
    for (let k = 0; k < n; k++) {
      const i = this.cursor++ % this.count;
      if (this.state[i] !== FlowerState.Resting) continue;
      const i3 = i * 3, i4 = i * 4;
      const age = (t - this.misc[i4 + 2]) / p.freshTime;
      if (age >= 1) {
        // Ya no es una flor fresca: se pega al piso y pasa a la alfombra.
        this.carpet.add(this.pos, this.quat, this.misc, i);
        this.release(i);
        continue;
      }
      if (still) continue;
      windAt(wind, this.pos[i3], 0.02, this.pos[i3 + 2], t, w);
      if (Math.hypot(w[0], w[2]) > this.holdAt(i, age)) {
        this.state[i] = FlowerState.Sliding;
        this.sliding++;
      }
    }
  }

  /** Viento necesario para mover la flor i donde está: más en el pasto, y cada vez más a medida que se aplasta. */
  private holdAt(i: number, age: number): number {
    const rough = roughnessAt(this.pos[i * 3], this.pos[i * 3 + 2]);
    return this.params.dragThreshold * this.grip[i] * (0.75 + 0.75 * rough) * (1 + 2 * age);
  }

  private slide(i: number, dt: number, t: number, wind: WindParams): void {
    const i3 = i * 3, i4 = i * 4;
    const { pos, vel, quat } = this;
    const w = this.w;
    windAt(wind, pos[i3], 0.02, pos[i3 + 2], t, w);
    const speed = Math.hypot(w[0], w[2]);
    const age = (t - this.misc[i4 + 2]) / this.params.freshTime;
    const hold = this.holdAt(i, age);

    // El viento la empuja; el roce con el suelo la frena.
    const k = 1 - Math.exp(-6 * dt);
    const push = Math.max(0, 1 - (0.6 * hold) / Math.max(speed, 1e-3));
    vel[i3] += (w[0] * push - vel[i3]) * k;
    vel[i3 + 2] += (w[2] * push - vel[i3 + 2]) * k;
    const vx = vel[i3], vz = vel[i3 + 2];
    const v = Math.hypot(vx, vz);
    pos[i3] += vx * dt;
    pos[i3 + 2] += vz * dt;

    // Rueda sobre sí misma, con pequeños saltos.
    if (v > 1e-3) {
      const size = this.misc[i4];
      const ang = (v * dt) / (size * 0.35);
      const s = Math.sin(ang * 0.5), c = Math.cos(ang * 0.5);
      const rx = (vz / v) * s, rz = (-vx / v) * s;
      const qx = quat[i4], qy = quat[i4 + 1], qz = quat[i4 + 2], qw = quat[i4 + 3];
      quat[i4] = c * qx + rx * qw - rz * qy;
      quat[i4 + 1] = c * qy + rz * qx - rx * qz;
      quat[i4 + 2] = c * qz + rz * qw + rx * qy;
      quat[i4 + 3] = c * qw - rx * qx - rz * qz;
      const rest = this.params.restHeight * (size / this.params.size);
      const under = surfaceAt(pos[i3], pos[i3 + 1], pos[i3 + 2]);
      // Se le acabó el asiento del banco: vuelve a caer, con el impulso que traía.
      if (under < pos[i3 + 1] - 0.1) {
        this.sliding--;
        this.state[i] = FlowerState.Falling;
        this.misc[i4 + 2] = -1;
        vel[i3 + 1] = 0;
        return;
      }
      pos[i3 + 1] = under + rest + size * 0.25 * Math.abs(Math.sin(this.phase[i3] + pos[i3] * 31 + pos[i3 + 2] * 27));
    }

    if (speed < 0.7 * hold) {
      this.sliding--;
      this.beginSettle(i, t, false);
    }
  }

  step(dt: number, t: number, wind: WindParams): void {
    const { pos, vel, quat, ang, state } = this;
    const p = this.params;
    const w = this.w;
    this.landed = 0;
    this.wake(dt, t, wind);

    for (let i = 0; i < this.count; i++) {
      const st = state[i];
      if (st === FlowerState.Resting || st === FlowerState.Free) continue;
      const i3 = i * 3;
      const i4 = i * 4;

      if (st === FlowerState.Settling) {
        this.settle(i, dt);
        continue;
      }
      if (st === FlowerState.Sliding) {
        this.slide(i, dt, t, wind);
        continue;
      }

      let qx = quat[i4], qy = quat[i4 + 1], qz = quat[i4 + 2], qw = quat[i4 + 3];

      // Eje de la flor (base -> boca) en el mundo: q * (0,1,0).
      const ax = 2 * (qx * qy - qw * qz);
      const ay = 1 - 2 * (qx * qx + qz * qz);
      const az = 2 * (qy * qz + qw * qx);

      windAt(wind, pos[i3], pos[i3 + 1], pos[i3 + 2], t, w);
      const ux = vel[i3] - w[0];
      const uy = vel[i3 + 1] - w[1];
      const uz = vel[i3 + 2] - w[2];
      const s = Math.hypot(ux, uy, uz);

      // Resistencia anisótropa.
      const upar = ux * ax + uy * ay + uz * az;
      const kA = this.kAxial[i];
      const kS = this.kSide[i];
      const px = ax * upar, py = ay * upar, pz = az * upar;
      const accX = -s * (kA * px + kS * (ux - px));
      const accY = -p.gravity - s * (kA * py + kS * (uy - py));
      const accZ = -s * (kA * pz + kS * (uz - pz));

      // Pares.
      let wx = ang[i3], wy = ang[i3 + 1], wz = ang[i3 + 2];
      let alX = 0, alY = 0, alZ = 0;
      if (s > 1e-4) {
        // Eje de equilibrio (fijo al cuerpo) en el mundo.
        const tx = this.trim[i3], ty = this.trim[i3 + 1], tz = this.trim[i3 + 2];
        const cx = qy * tz - qz * ty, cy = qz * tx - qx * tz, cz = qx * ty - qy * tx;
        const ex = tx + 2 * (qw * cx + qy * cz - qz * cy);
        const ey = ty + 2 * (qw * cy + qz * cx - qx * cz);
        const ez = tz + 2 * (qw * cz + qx * cy - qy * cx);
        // La boca queda atrás: el eje busca alinearse con -u.
        const g = -p.align * this.stab[i] * s;
        alX += g * (ey * uz - ez * uy);
        alY += g * (ez * ux - ex * uz);
        alZ += g * (ex * uy - ey * ux);
        // Giro sobre el eje, impulsado por el aire que entra por la base.
        const drive = -this.spin[i] * upar * s;
        alX += ax * drive;
        alY += ay * drive;
        alZ += az * drive;
      }
      // Amortiguación: distinta para el giro sobre el eje y para el cabeceo.
      const wpar = wx * ax + wy * ay + wz * az;
      const dT = p.tumbleDamping * s + 0.4;
      const dS = p.spinDamping * s + 0.2;
      alX -= dT * (wx - ax * wpar) + dS * ax * wpar;
      alY -= dT * (wy - ay * wpar) + dS * ay * wpar;
      alZ -= dT * (wz - az * wpar) + dS * az * wpar;
      // Pequeñas perturbaciones propias: ninguna flor es perfectamente simétrica.
      const ph = this.phase;
      const jit = 4 * s;
      alX += jit * Math.sin(5.3 * t + ph[i3]);
      alY += jit * Math.sin(4.1 * t + ph[i3 + 1]);
      alZ += jit * Math.sin(6.7 * t + ph[i3 + 2]);

      wx += alX * dt; wy += alY * dt; wz += alZ * dt;
      ang[i3] = wx; ang[i3 + 1] = wy; ang[i3 + 2] = wz;

      // q += 0.5 * dt * (w ⊗ q)
      const h = 0.5 * dt;
      const nx = qx + h * (wx * qw + wy * qz - wz * qy);
      const ny = qy + h * (wy * qw + wz * qx - wx * qz);
      const nz = qz + h * (wz * qw + wx * qy - wy * qx);
      const nw = qw + h * (-wx * qx - wy * qy - wz * qz);
      const inv = 1 / Math.hypot(nx, ny, nz, nw);
      qx = nx * inv; qy = ny * inv; qz = nz * inv; qw = nw * inv;
      quat[i4] = qx; quat[i4 + 1] = qy; quat[i4 + 2] = qz; quat[i4 + 3] = qw;

      vel[i3] += accX * dt;
      vel[i3 + 1] += accY * dt;
      vel[i3 + 2] += accZ * dt;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;

      // Suelo: casi no rebota; pierde el impulso y se acuesta.
      // El terreno solo se consulta cuando la flor ya está baja.
      const floor = pos[i3 + 1] > 1 ? 0 : surfaceAt(pos[i3], pos[i3 + 1], pos[i3 + 2]) + this.misc[i4] * 0.3;
      if (pos[i3 + 1] <= floor && vel[i3 + 1] < 0) {
        pos[i3 + 1] = floor;
        if (-vel[i3 + 1] * p.restitution > 0.2) {
          vel[i3 + 1] *= -p.restitution;
          vel[i3] *= 0.5;
          vel[i3 + 2] *= 0.5;
          ang[i3] *= 0.5; ang[i3 + 1] *= 0.5; ang[i3 + 2] *= 0.5;
        } else {
          this.beginSettle(i, t, true);
        }
      }
    }
  }

  private beginSettle(i: number, t: number, landing: boolean): void {
    const i3 = i * 3, i4 = i * 4;
    const q = this.quat;
    const qx = q[i4], qy = q[i4 + 1], qz = q[i4 + 2], qw = q[i4 + 3];
    const ax = 2 * (qx * qy - qw * qz);
    const ay = 1 - 2 * (qx * qx + qz * qz);
    const az = 2 * (qy * qz + qw * qx);

    // Se acuesta hacia donde ya estaba inclinada.
    let hx = ax, hz = az;
    let hl = Math.hypot(hx, hz);
    if (hl < 0.05) {
      const a = this.rng.next() * Math.PI * 2;
      hx = Math.cos(a); hz = Math.sin(a); hl = 1;
    }
    const tilt = REST_TILT * (0.6 + 0.8 * this.rng.next());
    const c = Math.cos(tilt) / hl;
    const tx = hx * c, ty = Math.sin(tilt), tz = hz * c;

    // Rotación más corta que lleva el eje actual al eje de reposo.
    let rx = ay * tz - az * ty, ry = az * tx - ax * tz, rz = ax * ty - ay * tx;
    let rw = 1 + ax * tx + ay * ty + az * tz;
    if (rw < 1e-4) { rx = 1; ry = 0; rz = 0; rw = 0; }
    const rn = 1 / Math.hypot(rx, ry, rz, rw);
    rx *= rn; ry *= rn; rz *= rn; rw *= rn;

    const f = this.settleFrom, to = this.settleTo;
    f[i4] = qx; f[i4 + 1] = qy; f[i4 + 2] = qz; f[i4 + 3] = qw;
    to[i4] = rw * qx + rx * qw + ry * qz - rz * qy;
    to[i4 + 1] = rw * qy - rx * qz + ry * qw + rz * qx;
    to[i4 + 2] = rw * qz + rx * qy - ry * qx + rz * qw;
    to[i4 + 3] = rw * qw - rx * qx - ry * qy - rz * qz;

    this.settleT[i] = 0;
    this.vel[i3 + 1] = 0;
    this.state[i] = FlowerState.Settling;
    if (landing) {
      this.misc[i4 + 2] = t;
      this.landed++;
    }
  }

  private settle(i: number, dt: number): void {
    const i3 = i * 3, i4 = i * 4;
    const u = Math.min(1, (this.settleT[i] += dt) / SETTLE_TIME);
    const e = 1 - (1 - u) * (1 - u);
    const f = this.settleFrom, to = this.settleTo, q = this.quat;
    const dot = f[i4] * to[i4] + f[i4 + 1] * to[i4 + 1] + f[i4 + 2] * to[i4 + 2] + f[i4 + 3] * to[i4 + 3];
    const sgn = dot < 0 ? -1 : 1;
    const x = f[i4] + (sgn * to[i4] - f[i4]) * e;
    const y = f[i4 + 1] + (sgn * to[i4 + 1] - f[i4 + 1]) * e;
    const z = f[i4 + 2] + (sgn * to[i4 + 2] - f[i4 + 2]) * e;
    const w = f[i4 + 3] + (sgn * to[i4 + 3] - f[i4 + 3]) * e;
    const n = 1 / Math.hypot(x, y, z, w);
    q[i4] = x * n; q[i4 + 1] = y * n; q[i4 + 2] = z * n; q[i4 + 3] = w * n;

    // Último deslizamiento sobre el suelo.
    const k = Math.exp(-14 * dt);
    this.vel[i3] *= k;
    this.vel[i3 + 2] *= k;
    this.pos[i3] += this.vel[i3] * dt;
    this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
    const rest = surfaceAt(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]) + this.params.restHeight * (this.misc[i4] / this.params.size);
    this.pos[i3 + 1] += (rest - this.pos[i3 + 1]) * e;

    if (u >= 1) {
      this.pos[i3 + 1] = rest;
      this.state[i] = FlowerState.Resting;
    }
  }
}
