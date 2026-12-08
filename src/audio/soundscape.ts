import type { Art } from '../art/direction';
import type { World } from '../sim/world';
import { gustAt, windAt } from '../sim/wind';

/**
 * El sonido del lugar. Nada está grabado: todo se genera acá, a partir del
 * mismo viento que mueve las ramas y lleva las flores. Cuando una ráfaga
 * cruza la copa, se la oye en el mismo instante en que se la ve.
 *
 * Capas: el aire (un soplo medio, según el viento donde está parado quien
 * mira), el roce de la copa (un susurro que asoma con la ráfaga) y, muy de tanto
 * en tanto, algo vivo a lo lejos: pájaros, un perro.
 *
 * Un navegador no deja sonar nada hasta que la persona hace un gesto. Se
 * intenta arrancar con el primer movimiento; si el navegador pide más, arranca
 * con el primer clic, toque o tecla.
 */
export class Soundscape {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private analyser!: AnalyserNode;
  private air!: { gain: GainNode; filter: BiquadFilterNode };
  private rustle!: { gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode };
  private far!: GainNode;
  private noise!: AudioBuffer;
  private muted = false;
  private out = [0, 0, 0];
  private timers: number[] = [];

  constructor(private world: World, private art: Art, private listener: readonly [number, number, number]) {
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

    // Un ruido parejo suena a lluvia. El viento respira: todo lo que es aire
    // pasa por un vaivén lento e irregular, hecho de dos ondas que no coinciden.
    const breath = ctx.createGain();
    breath.gain.value = 0.7;
    for (const [rate, depth] of [[0.11, 0.2], [0.29, 0.1]]) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const amount = ctx.createGain();
      amount.gain.value = depth;
      lfo.connect(amount).connect(breath.gain);
      lfo.start();
    }
    breath.connect(this.master);

    // El aire: un soplo de tono medio. Sin graves profundos, que suenan a
    // tormenta, y sin agudos, que suenan a llovizna.
    const airLow = ctx.createBiquadFilter();
    airLow.type = 'highpass';
    airLow.frequency.value = 160;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'lowpass';
    airFilter.frequency.value = 420;
    airFilter.Q.value = 0.7;
    const airSoft = ctx.createBiquadFilter();
    airSoft.type = 'lowpass';
    airSoft.frequency.value = 1100;
    const airGain = ctx.createGain();
    airGain.gain.value = 0;
    source().connect(airLow).connect(airFilter).connect(airSoft).connect(airGain).connect(breath);
    this.air = { gain: airGain, filter: airFilter };

    // El roce de la copa: apenas un susurro en una banda media, que asoma solo con la ráfaga.
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1000;
    band.Q.value = 0.9;
    const high = ctx.createBiquadFilter();
    high.type = 'lowpass';
    high.frequency.value = 2200;
    const rustleGain = ctx.createGain();
    rustleGain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    source().connect(band).connect(high).connect(rustleGain).connect(pan).connect(breath);
    this.rustle = { gain: rustleGain, filter: band, pan };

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

    const [x, y, z] = this.listener;
    windAt(wind, x, y, z, t, this.out);
    const speed = Math.min(1.5, Math.hypot(this.out[0], this.out[2]) / 2.5);
    this.air.gain.gain.setTargetAtTime(s.air * (0.1 + Math.pow(speed, 1.3)), now, 0.6);
    this.air.filter.frequency.setTargetAtTime(380 + 320 * speed, now, 0.6);

    const gust = Math.min(1.6, gustAt(wind, 0, 0, t));
    this.rustle.gain.gain.setTargetAtTime(s.rustle * Math.pow(gust, 1.5), now, 0.5);
    this.rustle.filter.frequency.setTargetAtTime(900 + 500 * gust, now, 0.5);
    // La ráfaga cruza la copa de un lado al otro.
    const across = gustAt(wind, 3, 0, t) - gustAt(wind, -3, 0, t);
    this.rustle.pan.pan.setTargetAtTime(Math.max(-0.6, Math.min(0.6, across * 1.5)), now, 0.3);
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
