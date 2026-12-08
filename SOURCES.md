# Fuentes

Todo lo que se consultó para hacer Jacaranda, por tema. De cada fuente se dice
qué se leyó de verdad: muchas se conocen solo por el resumen que devolvió la
búsqueda, y eso está marcado.

## Referencia visual

- Captura de Google Street View del lugar, noviembre de 2021: `references/origin-november-2021.png`. Imagen © Google.
- [Google Street View, noviembre de 2021](https://www.google.com/maps/@-34.5553701,-58.4323944,9a,75y,254.34h,85.94t/data=!3m8!1e1!3m6!1se3yStKiBr2j3kUXthPecmQ!2e0!5s20211101T000000!7i16384!8i8192), enlazada desde `VISION.md`.
- Foto de un jacarandá en noviembre y capturas de pantalla pasadas en la
  conversación (no están en el repositorio). De ahí salió quitar el follaje
  verde y colgar cada flor de una rama.

## El jacarandá: forma de la flor y floración

Leído: resultados de búsqueda, no las páginas completas.

- [Jacaranda mimosifolia — NYBG, monografía de Gentry](https://sweetgum.nybg.org/science/vh/monographs-details/?irn=11880)
- [Jacaranda mimosifolia — CUHK Herbarium](https://syhuherbarium.sls.cuhk.edu.hk/collections/factsheet-pro/jacaranda-mimosifolia/)
- [Jacaranda — Virginia Tech Dendrology](https://dendro.cnre.vt.edu/dendrology/syllabus/factsheet.cfm?ID=735)
- [Jacaranda mimosifolia — UF/IFAS](https://ask.ifas.ufl.edu/st317)
- [Jacaranda mimosifolia — UMH](https://protocolo.umh.es/en/?p=33376)
- [Jacaranda mimosifolia — laji.fi](https://laji.fi/taxon/MX.5009702)
- [Comenzaron a florecer los jacarandás — Buenos Aires Ciudad](https://buenosaires.gob.ar/noticias/comenzaron-florecer-los-jacarandas-en-las-calles-y-los-parques-portenos)
- [El Jacarandá — Minutouno](https://www.minutouno.com/el-jacaranda-n28051)
- [Jacaranda bloom in Buenos Aires — Rove](https://rove.me/es/to/buenos-aires/jacaranda-bloom)
- [El jacarandá vuelve a teñir de violeta — Infocampo](https://www.infocampo.com.ar/el-jacaranda-vuelve-a-tenir-de-violeta-las-calles-y-hogares-del-pais/)

## Cómo cae una flor

Leído: resultados de búsqueda, no los artículos.

- [Falling parallelograms: autogyration and tumbling — Cornell LASSP](https://www.lassp.cornell.edu/bibcite/reference/2705)
- [Flexibility and tumbling flight — MIT](https://thales.mit.edu/bush/?p=4350)
- [Drag of azalea-shaped flowers — Advanced Experimental Mechanics](https://www.jstage.jst.go.jp/article/aem/7/0/7_27/_article)

## Tecnología de render

Leído: resultados de búsqueda. Sirvió para decidir quedarse en WebGL2.

- [WebGPU is now supported in major browsers — web.dev](https://web.dev/blog/webgpu-supported-major-browsers)
- [WebGPURenderer — manual de Three.js](https://threejs.org/manual/en/webgpurenderer)
- [Interactive 3D with Three.js BatchedMesh and WebGPURenderer — Codrops](https://tympanus.net/codrops/2024/10/30/interactive-3d-with-three-js-batchedmesh-and-webgpurenderer/)

## Sonido del viento

### La fuente principal

- Andy Farnell, *Designing Sound*, MIT Press, 2010. Práctica 18, "Wind"
  (capítulo 41, páginas 471 a 481 del libro). Leído completo, de una copia en
  PDF que bajó el autor del proyecto; no está en el repositorio.
- [Programas de la práctica 18, publicados por MIT Press](https://mitp-content-server.mit.edu/books/content/sectbyfn/books_pres_0/8375/designing_sound.zip/practical18.html):
  `wind0.pd`, `wind1.pd`, `wind2.pd`, `wind4.pd` y `fcpan.pd`. Leídos
  completos. `wind4.pd` (la escena completa) es la base de
  `src/audio/soundscape.ts`.

Qué quedó del libro en el código: la idea de que el viento no suena solo sino
cada cosa que encuentra; un único ruido blanco para todas las voces; cada voz
oye el viento con su propio retraso; la voz de fondo de 800 Hz con su filtro de
un cero; la altura que sube con el viento y el nivel con su cuadrado.

Qué se cambió: la señal de velocidad es el viento de la escena y no la del
libro; los dos silbidos agudos de cable pasaron a ser cinco bandas más graves y
anchas; las voces de aberturas y de hojas están apagadas (la segunda, por
indicación del propio autor de que no es un buen efecto); los niveles se
ajustaron de oído.

### Lo demás

Leído: solo los resúmenes. Dieron el panorama, no código.

- [Creating Real-Time Aeroacoustic Sound Effects Using Physically Informed Models — Selfridge et al. (Napier)](https://napier-repository.worktribe.com/output/2871069/creating-real-time-aeroacoustic-sound-effects-using-physically-informed-models)
- [Creating Real-Time Aeroacoustic Sound Effects Using Physically Derived Models (Plymouth)](https://pearl.plymouth.ac.uk/handle/10026.1/16546)
- [Real-time physical model of an Aeolian harp — Selfridge, Moffat, Reiss, Avital (IOA)](https://www.ioa.org.uk/system/files/publications/R%20SELFRIDGE%20DJ%20MOFFAT%20JD%20REISS%20EJ%20AVITAL%20REAL-TIME%20PHYSICAL%20MODEL%20OF%20AN%20AEOLIAN%20HARP.pdf)
- [Real-time aerodynamic sound synthesis for slender objects (Stanford)](https://web.stanford.edu/~jw969/assets/projects/aerosound/aerosound.pdf)
- [Procedural audio modeling for particle-based environmental effects — Verron et al. (HAL)](https://hal.archives-ouvertes.fr/hal-00759818)
- [Physically Motivated Environmental Sound Synthesis for Virtual Worlds (Southampton)](https://eprints.soton.ac.uk/371709/1/137878.pdf)
- [Theatre wind machine perceptual evaluation, SMC 2019 — Keenan y Pauletto (White Rose)](https://eprints.whiterose.ac.uk/151269/1/SMC2019_paper.pdf)
- [A General Framework for Learning Procedural Audio Models of Environmental Sounds (arXiv)](https://arxiv.org/pdf/2303.02396)
- [Procedural audio review (Queen Mary)](https://www.eecs.qmul.ac.uk/~josh/documents/2023/Procedural%20audio%20review.pdf)

## Pájaros

### Qué especies

- [Más que el espacio verde (Hamartia)](https://hamartia.com.ar/verde-aves/):
  nota sobre un relevamiento de Lucas Leveau en 16 parques y plazas porteñas;
  las más observadas fueron zorzal colorado, torcaza y hornero. Leído: el
  resumen de la búsqueda. Es el único dato que respalda la elección; el
  benteveo se eligió sin cifra.
- [Dinámica estacional de la comunidad de aves en parques urbanos y cementerios de Buenos Aires (Ecología Austral)](https://ojs.ecologiaaustral.com.ar/index.php/Ecologia_Austral/article/view/2019). No se pudo leer.
- [Diversidad de aves en tres barrios de la ciudad de Buenos Aires (SciELO)](https://www.scielo.org.ar/scielo.php?script=sci_arttext&pid=S1852-73292009000200002). Leído: el resumen de la búsqueda.
- Censo de aves de la Ciudad 2012-2013. No se pudo leer: el sitio estaba en
  mantenimiento.

### Las grabaciones

Están en `public/audio/`, con sus créditos y licencias en
`public/audio/CREDITS.md`. Vienen de Wikimedia Commons y fueron grabadas en
Brasil.

- [Turdus rufiventris brasilian.ogg](https://commons.wikimedia.org/wiki/File:Turdus_rufiventris_brasilian.ogg) — Icoeng, CC0.
- [Furnarius rufus.ogg](https://commons.wikimedia.org/wiki/File:Furnarius_rufus.ogg) — Zimbres, CC BY-SA 3.0.
- [Pitangus sulphuratus call.ogg](https://commons.wikimedia.org/wiki/File:Pitangus_sulphuratus_call.ogg) — Eurico Zimbres, CC BY-SA 2.5.

## Herramientas

Three.js 0.187, Vite 8 y TypeScript 7 (ver `package.json`).
