/**
 * Dirección artística como datos. Nada de esto afecta la simulación.
 * Colores en sRGB (hex); el renderer los pasa a lineal.
 */
export const art = {
  /**
   * Sol bajo de tarde, de costado y algo a contraluz: las corolas se encienden
   * al trasluz y la sombra de la copa cruza el suelo que se ve.
   */
  sun: { azimuth: -3.0, elevation: 0.75, color: 0xffd9a6, intensity: 1.75 },
  /** Luz del cielo: es la que llena las sombras, y por eso son azuladas. */
  sky: { color: 0x9db8e2, intensity: 0.62 },
  /** Luz que rebota del pasto. */
  bounce: { color: 0x7f8a52, intensity: 0.3 },

  backdrop: {
    top: 0x4a82cc,
    horizon: 0xd9e3e6,
    /** Resplandor cálido alrededor del sol. */
    glow: 0xffe9c4,
    /** Arboleda del parque, cerca y lejos, y la ciudad apenas asomando. */
    trees: 0x3d5a33,
    treesFar: 0x8aa39c,
    jacaranda: 0x8a78c4,
    city: 0xb9c6cf,
  },
  /** Pasto verde de noviembre con manchones de tierra; a lo lejos se funde con el aire. */
  ground: {
    grass: 0x66783f,
    grassLight: 0x848f50,
    dirt: 0x8f8162,
    far: 0xa9b8a4,
    /** Sendero de polvo de ladrillo, rosado. */
    path: 0xb09488,
    /** El lago, a lo lejos: refleja el cielo. */
    lake: 0xa9c6de,
  },

  flower: {
    /** Lóbulos: violeta azulado del jacarandá, no magenta. */
    lobe: 0x7a63c9,
    lobeAlt: 0x8f79d6,
    /** Tubo: más pálido hacia la base. */
    tube: 0xa99be0,
    /** Garganta: casi blanca por dentro. */
    throat: 0xece6f7,
    /** Hacia dónde va al marchitarse. */
    wilted: 0x8b7a6b,
    translucency: 0.7,
  },

  tree: {
    /** Corteza gris parda, casi a contraluz. */
    bark: 0x6e6055,
    /** Cantidad aproximada de corolas en la copa. */
    flowers: 28000,
    /** Algo más grandes que las reales: de lejos, pocas flores grandes leen como muchas chicas. */
    flowerSize: 0.058,
    /** Ramas de hasta este radio (m) llevan racimos. */
    floweringRadius: 0.016,
    panicleLength: 0.36,
    panicleWidth: 0.15,
    /** Verde nuevo, algo amarillo: hojas recién salidas. */
    leaf: 0x66803a,
    /** Fracción de ramitas que ya tienen hojas. Pocas: el árbol florece casi pelado. */
    leafy: 0.4,
    leafLength: 0.3,
  },

  /** Matas de pasto alrededor del árbol. Distancias en metros. */
  grass: {
    /** Hasta dónde llegan, desde el tronco. */
    radius: 13,
    /** Matas por metro cuadrado. */
    density: 45,
    /** Bajo, de parque cortado: las flores quedan a la vista. */
    height: 0.05,
    blades: 4,
    spread: 0.035,
    width: 0.011,
  },

  bench: { wood: 0x2f5e3c, legs: 0x2a2f2b, position: [-3.4, 0, 0.9] as const, heading: 0.55 },

  /** Bajo el borde de la copa, a la altura de los ojos, mirando hacia el tronco. */
  camera: {
    fov: 54,
    position: [1.4, 1.58, 5.6] as const,
    target: [-0.5, 2.25, 0] as const,
    /** Cuánto mueve la mirada el puntero. Ángulos en radianes, distancias en metros. */
    gaze: {
      yaw: 0.16,
      up: 0.2,
      down: 0.1,
      /** Corrimiento lateral del punto de vista: da el paralaje. */
      shift: 0.07,
      /** Segundos de retraso con que la mirada sigue al puntero. */
      lag: 0.45,
      /** Vaivén propio, sin tocar nada. */
      drift: 0.0035,
      breath: 0.004,
    },
  },
};
export type Art = typeof art;
