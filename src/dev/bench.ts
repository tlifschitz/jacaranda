import type { Stage } from '../render/stage';
import type { World } from '../sim/world';
import { gustAt } from '../sim/wind';

/**
 * Mediciones para desarrollo; no forman parte de la experiencia.
 * Se usan desde la consola: bench(), flicker(...), violet(...).
 * Las regiones van en fracciones de la pantalla, con el origen abajo a la izquierda.
 */
type Region = [x: number, y: number, w: number, h: number];

export function installBench(world: World, stage: Stage): void {
  const s = stage as unknown as { renderer: import('three').WebGLRenderer };
  const gl = s.renderer.getContext();
  const px = new Uint8Array(4);

  const frameMs = (): number => {
    const t: number[] = [];
    for (let i = 0; i < 24; i++) {
      const a = performance.now();
      // De a pares: la sombra se actualiza cuadro por medio.
      stage.render(0);
      stage.render(0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      t.push((performance.now() - a) / 2);
    }
    t.sort((x, y) => x - y);
    return +t[t.length >> 1].toFixed(2);
  };

  const grab = (r: Region): Uint8Array => {
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const w = Math.floor(W * r[2]), h = Math.floor(H * r[3]);
    const p = new Uint8Array(w * h * 4);
    gl.readPixels(Math.floor(W * r[0]), Math.floor(H * r[1]), w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
    return p;
  };

  const api = {
    /** Costo por cuadro al entrar y con la alfombra llena (adelanta dos horas). */
    bench() {
      const entry = frameMs();
      const a = performance.now();
      for (let i = 0; i < 72000; i++) world.advance(0.1);
      const simMsPerSecond = +((performance.now() - a) / 7200).toFixed(3);
      const full = frameMs();
      return { entryMs: entry, fullMs: full, simMsPerSecond, triangles: s.renderer.info.render.triangles, carpet: world.carpet.count };
    },
    /** Porcentaje de píxeles que saltan entre cuadros consecutivos, al ritmo real de 30 por segundo. */
    flicker(region: Region, steps = 40) {
      stage.render(0);
      let prev = grab(region);
      let total = 0, big = 0, n = 0;
      for (let f = 0; f < steps; f++) {
        world.advance(1 / 30);
        stage.render(0);
        const cur = grab(region);
        for (let i = 0; i < cur.length; i += 4) {
          const d = Math.abs(cur[i] - prev[i]) + Math.abs(cur[i + 1] - prev[i + 1]) + Math.abs(cur[i + 2] - prev[i + 2]);
          total += d;
          if (d > 90) big++;
          n++;
        }
        prev = cur;
      }
      return { jumpingPct: +((100 * big) / n).toFixed(3), meanDiff: +(total / n).toFixed(3) };
    },
    /** Adelanta hasta que haya una ráfaga sobre el árbol: ahí es donde más se mueve todo. */
    toGust(level = 0.45) {
      for (let i = 0; i < 20000 && gustAt(world.params.wind, 0, 0, world.time) < level; i++) world.advance(0.1);
      return +gustAt(world.params.wind, 0, 0, world.time).toFixed(2);
    },
    /** Como flicker, pero solo sobre los píxeles violetas: cuánto cambia el brillo de las flores. */
    flowerFlicker(region: Region, steps = 40) {
      const isViolet = (p: Uint8Array, i: number) => p[i + 2] > p[i + 1] + 28 && p[i] > p[i + 1] + 6;
      stage.render(0);
      let prev = grab(region);
      let total = 0, big = 0, n = 0;
      for (let f = 0; f < steps; f++) {
        world.advance(1 / 30);
        stage.render(0);
        const cur = grab(region);
        for (let i = 0; i < cur.length; i += 4) {
          if (!isViolet(cur, i) && !isViolet(prev, i)) continue;
          const d = Math.abs(cur[i] - prev[i]) + Math.abs(cur[i + 1] - prev[i + 1]) + Math.abs(cur[i + 2] - prev[i + 2]);
          total += d;
          if (d > 60) big++;
          n++;
        }
        prev = cur;
      }
      return { jumpingPct: +((100 * big) / n).toFixed(2), meanDiff: +(total / n).toFixed(2), pixels: Math.round(n / steps) };
    },
    /** Fracción de píxeles violetas en una región. */
    violet(region: Region) {
      stage.render(0);
      const p = grab(region);
      let v = 0;
      for (let i = 0; i < p.length; i += 4) if (p[i + 2] > p[i + 1] + 12 && p[i] > p[i + 1] - 4) v++;
      return +((100 * v) / (p.length / 4)).toFixed(2);
    },
  };
  Object.assign(window, api);
}
