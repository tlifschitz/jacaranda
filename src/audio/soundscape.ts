import type { Art } from '../art/direction';
import type { World } from '../sim/world';
import { windAt } from '../sim/wind';

/** Las voces del viento, con los nombres que les da el libro. */
export type Voice = 'buildings' | 'doorways' | 'wires' | 'leaves';

/**
 * El sonido del lugar. Salvo los pájaros, nada está grabado: se genera acá.
 *
 * El viento sigue la escena completa del capítulo de viento de "Designing
 * Sound" de Andy Farnell (programa wind4.pd, publicado por MIT Press junto al
 * libro). La idea es que el viento no suena por sí mismo: suena cada cosa que
 * el aire encuentra. Un solo ruido blanco alimenta cuatro grupos de voces, y
 * cada voz oye la velocidad del viento con su propio retraso, como si la
 * ráfaga le llegara un poco después:
 *  - buildings: ruido en banda ancha alrededor de 800 Hz, el fondo;
 *  - doorways: dos resonancias angostas (200 y 400 Hz) que solo suenan en una
 *    franja de velocidades, como una abertura que zumba con cierto viento;
 *  - wires: en el libro, dos silbidos agudos de cable; acá, varias bandas más
 *    graves y anchas cuya altura sube con el viento: las ramitas del árbol;
 *  - leaves: ruido ralo, hecho de los picos que pasan un umbral que baja
 *    cuando sopla, entre 200 y 4000 Hz.
 * Las constantes son las del programa. Lo único distinto es la señal de
 * velocidad: el libro genera la suya; acá es el viento de la escena, para que
 * lo que se oye coincida con lo que se ve.
 *
 * Encima, muy de tanto en tanto, lo vivo: pájaros (grabaciones reales de
 * tres especies comunes en Buenos Aires; ver public/audio/CREDITS.md) y un
 * perro lejos, sintetizado.
 *
 * Un navegador no deja sonar nada hasta que la persona hace un gesto. Se
 * intenta arrancar con el primer movimiento; si el navegador pide más, arranca
 * con el primer clic, toque o tecla.
 */
export class Soundscape {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private analyser!: AnalyserNode;
  private v!: {
    buildings: { level: AudioParam; zero: AudioParam };
    wires: { tone: AudioParam; level: AudioParam }[];
    doorways: { level: AudioParam; rate: AudioParam }[];
    leaves: { threshold: AudioParam; scale: AudioParam; level: AudioParam };
    mix: Record<Voice, GainNode>;
  };
  private far!: GainNode;
  private noise!: AudioBuffer;
  private muted = false;
  private leafWind = 0.3;
  private songs = new Map<string, AudioBuffer>();
  private solo: Voice | undefined;
  private out = [0, 0, 0];
  private timers: number[] = [];

  constructor(private world: World, private art: Art) {
    const events = ['pointermove', 'pointerdown', 'pointerup', 'click', 'keydown', 'touchend'] as const;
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
    // Se intenta sonar desde el arranque. El navegador solo lo permite si la
    // persona ya le dio permiso al sitio o lo visita seguido; si no, el sonido
    // queda esperando el primer clic, toque o tecla.
    this.start();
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
    // En un teléfono el contexto puede quedar "interrumpido", no solo suspendido.
    if (ctx.state !== 'running') void ctx.resume();
  }

  private build(): void {
    const s = this.art.sound;
    // En iPhone el sonido de una página calla con el interruptor de silencio,
    // salvo que la página se declare como reproducción, igual que un reproductor.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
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

    // --- Viento: escena completa de Farnell (wind4.pd) ---
    const white = source();
    const wind = ctx.createGain();
    wind.gain.value = s.wind;
    wind.connect(this.master);
    const mix = {} as Record<Voice, GainNode>;
    for (const name of ['buildings', 'doorways', 'wires', 'leaves'] as const) {
      mix[name] = ctx.createGain();
      mix[name].gain.value = s.voices[name];
      mix[name].connect(wind);
    }
    // Posición en el estéreo, de 0 (izquierda) a 1 (derecha), como en el libro.
    const panned = (position: number, to: AudioNode) => {
      const pan = ctx.createStereoPanner();
      pan.pan.value = position * 2 - 1;
      pan.connect(to);
      return pan;
    };
    const bandpass = (frequency: number, q: number) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = frequency;
      f.Q.value = q;
      return f;
    };
    const level = (value = 0) => {
      const g = ctx.createGain();
      g.gain.value = value;
      return g;
    };

    // buildings: banda de 800 Hz, y un filtro de un cero que la aclara cuando sopla.
    {
      const amount = level();
      const direct = level(1), late = ctx.createDelay(0.01), minus = level();
      late.delayTime.value = 1 / ctx.sampleRate;
      const out = level(0.2);
      white.connect(bandpass(800, 1)).connect(amount);
      amount.connect(direct).connect(out);
      amount.connect(late).connect(minus).connect(out);
      out.connect(panned(0.51, mix.buildings));
      this.v = { buildings: { level: amount.gain, zero: minus.gain }, wires: [], doorways: [], leaves: null!, mix };
    }

    // wires: en el libro son dos silbidos agudos y afinados, de cable. Un árbol
    // son muchas ramitas de grosores distintos: varias bandas más graves y
    // anchas, cada una con su altura y su retraso, que se funden en un soplo.
    for (const twig of s.twigs) {
      const tone = bandpass(twig.low, s.twigQ);
      const amount = level();
      white.connect(tone).connect(amount).connect(panned(twig.pan, mix.wires));
      this.v.wires.push({ tone: tone.frequency, level: amount.gain });
    }

    // doorways: una resonancia angosta que late, y solo con cierto viento.
    for (const [frequency, position] of [[200, 0.03], [400, 0.91]]) {
      const amount = level();
      const beat = level();
      const osc = ctx.createOscillator();
      osc.frequency.value = 20;
      osc.connect(beat.gain);
      osc.start();
      white.connect(bandpass(frequency, 40)).connect(amount).connect(beat).connect(panned(position, mix.doorways));
      this.v.doorways.push({ level: amount.gain, rate: osc.frequency });
    }

    // leaves: del ruido solo pasan los picos que superan un umbral.
    {
      const offset = ctx.createConstantSource();
      offset.offset.value = -1;
      offset.start();
      const rectify = ctx.createWaveShaper();
      const curve = new Float32Array(2049);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.max(0, (i / (curve.length - 1)) * 2 - 1);
      rectify.curve = curve;
      const scale = level();
      const low = ctx.createBiquadFilter();
      low.type = 'highpass';
      low.frequency.value = 200;
      const top = ctx.createBiquadFilter();
      top.type = 'lowpass';
      top.frequency.value = 4000;
      const amount = level();
      white.connect(rectify);
      offset.connect(rectify);
      rectify.connect(scale).connect(low).connect(top).connect(amount).connect(panned(0.71, mix.leaves));
      this.v.leaves = { threshold: offset.offset, scale: scale.gain, level: amount.gain };
    }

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

    this.only(this.solo);
    void this.loadBirds();
    this.later(s.birds.every[0] * 0.5, () => this.bird());
    this.later(s.dog.every[0] * 0.5, () => this.dog());
  }

  /** Sigue al viento. Se llama una vez por cuadro; dt: segundos desde el anterior. */
  update(dt = 1 / 60): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const s = this.art.sound;
    const wind = this.world.params.wind;
    const t = this.world.time;
    const now = ctx.currentTime;

    // Velocidad del viento de 0 a 1, como la que usa el libro, con el retraso de cada voz.
    const speed = (delay: number) => {
      windAt(wind, 0, 5, 0, t - delay, this.out);
      return Math.min(1, Math.hypot(this.out[0], this.out[2]) / s.fullWind);
    };
    const v = this.v;
    const quick = 0.03;

    const w0 = speed(0);
    v.buildings.level.setTargetAtTime(w0 + 0.2, now, quick);
    v.buildings.zero.setTargetAtTime(-Math.min(0.99, (w0 + 0.2) * 0.6), now, quick);

    // La altura sube con el viento y el nivel con su cuadrado, como en el libro.
    s.twigs.forEach((twig, i) => {
      const w = speed(twig.delay);
      v.wires[i].tone.setTargetAtTime(twig.low + (twig.high - twig.low) * w, now, quick);
      v.wires[i].level.setTargetAtTime((w + twig.onset) * (w + twig.onset) * s.twigLevel, now, quick);
    });

    // Cada abertura responde a una franja de velocidades; fuera de ella calla.
    const window = (w: number, lo: number, hi: number) =>
      Math.cos(2 * Math.PI * ((Math.min(hi, Math.max(lo, w)) - lo) * 2 - 0.25));
    const d1 = Math.max(0, window(speed(0.3), 0.25, 0.5)), d2 = Math.max(0, window(speed(0.1), 0.35, 0.6));
    // El libro suaviza con pasabajos de 0,1 y 0,5 Hz: constantes de tiempo de 1,6 y 0,32 s.
    v.doorways[0].level.setTargetAtTime(d1 * 2, now, 1.6);
    v.doorways[0].rate.setTargetAtTime(20 + 100 * d1, now, 1.6);
    v.doorways[1].level.setTargetAtTime(d2 * 2, now, 0.32);
    v.doorways[1].rate.setTargetAtTime(30 + 200 * d2, now, 0.32);

    // Hojas: el viento de hace 3 s, muy suavizado (pasabajos de 0,07 Hz).
    this.leafWind += (speed(3) + 0.3 - this.leafWind) * Math.min(1, dt / 2.3);
    const e = this.leafWind;
    const threshold = 1 - 0.4 * e;
    v.leaves.threshold.setTargetAtTime(-threshold, now, quick);
    v.leaves.scale.setTargetAtTime(threshold, now, quick);
    v.leaves.level.setTargetAtTime(Math.max(0, e - 0.2) * 0.8, now, quick);
  }

  /** Deja sonar una sola voz del viento, o todas si no se nombra ninguna. Para oír qué aporta cada una. */
  only(voice?: Voice): void {
    this.solo = voice;
    if (!this.ctx) return;
    for (const name of Object.keys(this.v.mix) as Voice[]) {
      this.v.mix[name].gain.value = !voice || voice === name ? this.art.sound.voices[name] : 0;
    }
  }

  private later(seconds: number, run: () => void): void {
    this.timers.push(window.setTimeout(run, seconds * 1000));
  }

  private between([a, b]: readonly [number, number]): number {
    return a + Math.random() * (b - a);
  }

  /** Baja y decodifica las grabaciones de pájaros. Si alguna falla, ese pájaro no canta. */
  private async loadBirds(): Promise<void> {
    const ctx = this.ctx!;
    await Promise.all(
      this.art.sound.birds.species.map(async (species) => {
        try {
          const data = await (await fetch(import.meta.env.BASE_URL + species.file)).arrayBuffer();
          this.songs.set(species.file, await ctx.decodeAudioData(data));
        } catch {
          // Sin la grabación no hay canto; el resto sigue.
        }
      }),
    );
  }

  /** Un pájaro, lejos: un fragmento de la grabación de alguna de las especies. */
  private bird(): void {
    const s = this.art.sound.birds;
    const ctx = this.ctx!;
    this.later(this.between(s.every), () => this.bird());
    if (ctx.state !== 'running') return;
    const ready = s.species.filter((species) => this.songs.has(species.file));
    if (!ready.length) return;
    const species = ready[Math.floor(Math.random() * ready.length)];
    const [start, length] = species.phrases[Math.floor(Math.random() * species.phrases.length)];

    const source = ctx.createBufferSource();
    source.buffer = this.songs.get(species.file)!;
    const env = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    source.connect(env).connect(pan).connect(this.far);
    const loud = s.gain * species.gain * (0.4 + 0.6 * Math.random());
    const at = ctx.currentTime + 0.05;
    const fade = 0.25;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(loud, at + fade);
    env.gain.setValueAtTime(loud, at + length - fade);
    env.gain.linearRampToValueAtTime(0, at + length);
    source.start(at, start, length);
    source.onended = () => pan.disconnect();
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
