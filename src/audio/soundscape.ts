import type { Art } from '../art/direction';
import type { World } from '../sim/world';
import { windAt } from '../sim/wind';

/**
 * El sonido del lugar. Nada está grabado: todo se genera acá, a partir del
 * mismo viento que mueve las ramas y lleva las flores.
 *
 * El viento no suena por sí mismo: suena cada cosa que el aire encuentra. Por
 * eso no hay una capa de "ruido de viento" sino voces separadas, cada una con
 * su propio viento:
 *  - dos arboledas lejanas, a izquierda y derecha, cuyo murmullo crece cuando
 *    la ráfaga llega hasta ellas (no al mismo tiempo que al árbol);
 *  - las ramas finas del jacarandá, que silban: un tono cuya altura sube con
 *    la velocidad del aire y baja con el grosor de la rama (tono eólico,
 *    f = 0,2 · velocidad / diámetro). Con brisa no se oyen; asoman en la ráfaga.
 * En calma queda casi silencio, y sobre eso lo vivo: pájaros, un perro lejos.
 *
 * Un navegador no deja sonar nada hasta que la persona hace un gesto. Se
 * intenta arrancar con el primer movimiento; si el navegador pide más, arranca
 * con el primer clic, toque o tecla.
 */
export class Soundscape {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private analyser!: AnalyserNode;
  private groves: { gain: GainNode; filter: BiquadFilterNode; x: number; z: number }[] = [];
  private twigs: { gain: GainNode; filter: BiquadFilterNode; diameter: number }[] = [];
  private far!: GainNode;
  private noise!: AudioBuffer;
  private muted = false;
  private out = [0, 0, 0];
  private timers: number[] = [];

  constructor(private world: World, private art: Art) {
    const events = ['pointermove', 'pointerdown', 'pointerup', 'keydown', 'touchend'] as const;
    const wake = () => {
      this.start();
      if (this.ctx?.state === 'running') for (const e of events) window.removeEventListener(e, wake);
    };
    for (const e of events) window.addEventListener(e, wake, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'm' || e.key === 'M') this.setMuted(!this.muted);
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(muted ? 0 : this.art.sound.volume, this.ctx.currentTime, 0.4);
  }

  /** Nivel de salida actual (valor eficaz), para medir sin oír. */
  level(): number {
    if (!this.ctx) return 0;
    const data = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += v * v;
    return Math.sqrt(sum / data.length);
  }

  private start(): void {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') void ctx.resume();
  }

  private build(): void {
    const s = this.art.sound;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    // Entra de a poco: el sonido no irrumpe.
    ctx.addEventListener('statechange', () => {
      if (ctx.state === 'running' && !this.muted) this.master.gain.setTargetAtTime(s.volume, ctx.currentTime, 1.5);
    });
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.master.connect(this.analyser);
    this.master.connect(ctx.destination);

    // Ruido blanco en bucle: la materia prima del aire y del follaje.
    this.noise = ctx.createBuffer(2, ctx.sampleRate * 5, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = this.noise.getChannelData(ch);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = () => {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      n.loopStart = Math.random() * 2;
      n.start();
      return n;
    };

    // Arboledas lejanas: una banda angosta y sorda. De lejos el follaje no
    // sisea: el aire se come los agudos y queda un murmullo.
    for (const g of s.groves) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = g.tone;
      band.Q.value = 1.4;
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = 1300;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      pan.pan.value = g.pan;
      source().connect(band).connect(dull).connect(gain).connect(pan).connect(this.master);
      this.groves.push({ gain, filter: band, x: g.position[0], z: g.position[1] });
    }

    // Ramas finas: cada grosor silba en su altura. Un filtro muy angosto sobre
    // ruido da un tono con aliento, que tiembla solo, como un silbido de verdad.
    s.twigs.forEach((diameter, i) => {
      const tone = ctx.createBiquadFilter();
      tone.type = 'bandpass';
      tone.frequency.value = 200;
      tone.Q.value = 28;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      pan.pan.value = (i / Math.max(1, s.twigs.length - 1)) * 0.8 - 0.4;
      source().connect(tone).connect(gain).connect(pan).connect(this.master);
      this.twigs.push({ gain, filter: tone, diameter });
    });

    // Lo lejano: apagado y con un eco corto, que es lo que lo pone lejos.
    this.far = ctx.createGain();
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 5200;
    const echo = ctx.createDelay(0.5);
    echo.delayTime.value = 0.19;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.far.connect(dull).connect(this.master);
    dull.connect(echo).connect(feedback).connect(echo);
    echo.connect(wet).connect(this.master);

    this.later(s.birds.every[0] * 0.5, () => this.bird());
    this.later(s.dog.every[0] * 0.5, () => this.dog());
  }

  /** Sigue al viento. Se llama una vez por cuadro. */
  update(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const s = this.art.sound;
    const wind = this.world.params.wind;
    const t = this.world.time;
    const now = ctx.currentTime;

    // Cada arboleda con el viento que le llega a ella. El ruido del follaje
    // crece mucho más rápido que la velocidad: con brisa casi no existe.
    for (const g of this.groves) {
      windAt(wind, g.x, 6, g.z, t, this.out);
      const v = Math.min(1.6, Math.hypot(this.out[0], this.out[2]) / 2.2);
      g.gain.gain.setTargetAtTime(s.grove * v * v * v, now, 0.9);
    }

    // Las ramas del árbol, con el viento de la copa.
    windAt(wind, 0, 5, 0, t, this.out);
    const speed = Math.hypot(this.out[0], this.out[2]);
    const push = Math.min(1.5, speed / 2.5);
    for (const w of this.twigs) {
      const f = Math.min(1400, Math.max(60, (0.2 * speed) / w.diameter));
      w.filter.frequency.setTargetAtTime(f, now, 0.3);
      w.gain.gain.setTargetAtTime(s.whistle * Math.pow(push, 4), now, 0.5);
    }
  }

  private later(seconds: number, run: () => void): void {
    this.timers.push(window.setTimeout(run, seconds * 1000));
  }

  private between([a, b]: readonly [number, number]): number {
    return a + Math.random() * (b - a);
  }

  /** Una nota: un tono puro que sube o baja, con ataque y caída suaves. */
  private note(at: number, from: number, to: number, length: number, gain: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + Math.min(0.015, length * 0.3));
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  /** Un pájaro, lejos: silbido de dos o tres notas, un trino o unos gorjeos. */
  private bird(): void {
    const s = this.art.sound.birds;
    const ctx = this.ctx!;
    this.later(this.between(s.every), () => this.bird());
    if (ctx.state !== 'running') return;

    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.far);
    const loud = s.gain * (0.35 + 0.65 * Math.random());
    const kind = Math.floor(Math.random() * 3);
    const base = 2300 + Math.random() * 1900;
    let at = ctx.currentTime + 0.05;
    const phrases = 1 + Math.floor(Math.random() * 3);
    for (let p = 0; p < phrases; p++) {
      if (kind === 0) {
        const notes = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < notes; i++) {
          const f = base * (1 - 0.12 * i);
          const len = 0.13 + Math.random() * 0.1;
          this.note(at, f, f * 0.93, len, loud, pan);
          at += len + 0.07;
        }
      } else if (kind === 1) {
        const pips = 6 + Math.floor(Math.random() * 7);
        for (let i = 0; i < pips; i++) {
          const f = base * 1.35 * (1 + 0.015 * i);
          this.note(at, f, f * 1.06, 0.04, loud * 0.8, pan);
          at += 0.07;
        }
      } else {
        const sweeps = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < sweeps; i++) {
          this.note(at, base * 0.9, base * 1.4, 0.075, loud, pan);
          at += 0.13 + Math.random() * 0.04;
        }
      }
      at += 0.6 + Math.random() * 0.9;
    }
    window.setTimeout(() => pan.disconnect(), (at - ctx.currentTime + 2) * 1000);
  }

  /** Un perro que ladra dos o tres veces, del otro lado del parque. */
  private dog(): void {
    const s = this.art.sound.dog;
    const ctx = this.ctx!;
    this.later(this.between(s.every), () => this.dog());
    if (ctx.state !== 'running') return;

    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() < 0.5 ? -1 : 1) * (0.4 + 0.5 * Math.random());
    // La distancia se come los agudos.
    const distance = ctx.createBiquadFilter();
    distance.type = 'lowpass';
    distance.frequency.value = 1300;
    distance.connect(pan).connect(this.far);
    const pitch = 230 + Math.random() * 90;
    let at = ctx.currentTime + 0.05;
    const barks = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < barks; i++) {
      const len = 0.13 + Math.random() * 0.05;
      // La voz: un tono áspero que cae, pasado por la resonancia del hocico.
      const voice = ctx.createOscillator();
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(pitch * 1.25, at);
      voice.frequency.exponentialRampToValueAtTime(pitch * 0.75, at + len);
      const mouth = ctx.createBiquadFilter();
      mouth.type = 'bandpass';
      mouth.frequency.value = 760;
      mouth.Q.value = 2.2;
      // El aire del ladrido.
      const breath = ctx.createBufferSource();
      breath.buffer = this.noise;
      breath.loopStart = Math.random() * 3;
      const rasp = ctx.createBiquadFilter();
      rasp.type = 'bandpass';
      rasp.frequency.value = 1100;
      rasp.Q.value = 1.2;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(s.gain, at + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, at + len);
      voice.connect(mouth).connect(env);
      breath.connect(rasp).connect(env);
      env.connect(distance);
      voice.start(at); voice.stop(at + len + 0.02);
      breath.start(at, Math.random() * 3); breath.stop(at + len + 0.02);
      at += len + 0.18 + Math.random() * 0.35;
    }
    window.setTimeout(() => distance.disconnect(), (at - ctx.currentTime + 2) * 1000);
  }
}
