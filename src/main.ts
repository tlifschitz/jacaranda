import { art as afternoon, sunset, type Art } from './art/direction';
import { Soundscape } from './audio/soundscape';
import { Stage } from './render/stage';
import { growTree } from './sim/tree';
import { placeSeat } from './sim/ground';
import { World, defaultWorld } from './sim/world';

// Cada visita tiene su propia historia; ?seed=N permite volver a una en particular.
const query = new URLSearchParams(location.search);
const requested = Number(query.get('seed'));
const seed = Number.isFinite(requested) && requested > 0 ? requested : (Math.random() * 2 ** 31) | 0;
// El árbol es siempre el mismo; lo que cambia en cada visita es lo que le pasa.
// ?light=sunset prueba el atardecer: sol bajo y naranja, con rayos entre las ramas.
const art: Art = structuredClone(afternoon);
if (query.get('light') === 'sunset') {
  for (const [group, values] of Object.entries(sunset)) Object.assign(art[group as keyof Art], values);
}
const loadStart = performance.now();
const tree = growTree();
// ?fill=N prueba otra cantidad de racimos extra por ramita (0 a 8).
const fill = Number(query.get('fill'));
const canopy = { ...defaultWorld.canopy };
if (query.has('fill') && Number.isFinite(fill)) canopy.sidePanicles = Math.min(8, Math.max(0, Math.round(fill)));
// El asiento del banco existe para las flores antes de que caiga la primera.
placeSeat({ x: art.bench.position[0], z: art.bench.position[2], heading: art.bench.heading, ...art.bench.seat });
// Se entra con el piso limpio y el árbol apurado, para ver cómo se va llenando.
// ?carpet=1 entra, en cambio, con la alfombra de una hora de flores ya caída.
const empty = query.get('carpet') === '1' ? {} : { past: 0, prewarm: 0, rush: 25 };
const world = new World({ ...defaultWorld, seed, canopy, ...empty }, tree);
// Variantes en exploración: ?view=bench sienta al visitante en el banco; ?shadow=1 le da sombra propia.
const stage = new Stage(document.getElementById('scene') as HTMLCanvasElement, world, tree, art, {
  seated: query.get('view') === 'bench',
  ownShadow: query.get('shadow') === '1',
});

// ?mute=1 arranca en silencio; la tecla M lo alterna.
const sound = new Soundscape(world, art);
if (query.get('mute') === '1') sound.setMuted(true);
// ?only=buildings|doorways|wires|leaves deja sonar una sola voz del viento, para oír qué aporta.
const only = query.get('only');
if (only === 'buildings' || only === 'doorways' || only === 'wires' || only === 'leaves') sound.only(only);

// La entrada se va con el clic en "Empezar". Ese clic es además el gesto que el
// navegador exige para dejar sonar la página.
// En un teléfono, el primer toque deja que el movimiento del aparato guíe la
// mirada y, donde el navegador lo permite, pone la escena en pantalla completa.
if (window.matchMedia('(pointer: coarse)').matches) {
  const first = () => {
    window.removeEventListener('touchend', first);
    stage.enableMotion();
    const page = document.documentElement;
    if (page.requestFullscreen && !document.fullscreenElement) void page.requestFullscreen().catch(() => {});
  };
  window.addEventListener('touchend', first);
}

const intro = document.getElementById('intro');
document.getElementById('begin')?.addEventListener('click', () => {
  intro?.classList.add('leaving');
  // Se recuerda en este navegador, sin datos de la persona, para no mostrarla de nuevo.
  try {
    localStorage.setItem('jacaranda-entered', '1');
  } catch {
    // Sin almacenamiento, la entrada volverá a aparecer.
  }
  window.setTimeout(() => intro?.remove(), 1800);
});

const loadMs = performance.now() - loadStart;

let last = performance.now();
function frame(now: number): void {
  const elapsed = (now - last) / 1000;
  last = now;
  // El mundo recupera todo el tiempo que pasó, aunque la pestaña haya estado oculta.
  world.advance(elapsed);
  // La mirada y el sonido no: retoman desde donde estaban.
  const shown = Math.min(elapsed, 0.1);
  stage.render(shown);
  sound.update(shown);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Solo para ajustar a mano desde la consola durante el desarrollo.
if (import.meta.env.DEV) {
  Object.assign(window, { world, art, seed, stage, loadMs, sound });
  void import('./dev/bench').then((m) => m.installBench(world, stage));
}
