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
    /** Sendero de piedritas: gris cálido. */
    path: 0x9a9793,
    /** El lago, a lo lejos: refleja el cielo. */
    lake: 0xa9c6de,
  },

  flower: {
    /** Hasta esta distancia de quien mira (m), las flores del piso se dibujan con más detalle. */
    nearDetail: 2.5,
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
    /** Gris pardo claro, como la corteza del jacarandá adulto. */
    bark: 0x9b8d7b,
    /** Verde nuevo, algo amarillo: hojas recién salidas. */
    leaf: 0x66803a,
    /** Fracción de ramitas que ya tienen hojas. Ninguna: en noviembre el árbol florece pelado, todo violeta. */
    leafy: 0,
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

  /**
   * Sonido. Volúmenes de 0 a 1; tiempos en segundos. Todo es tenue: acompaña.
   */
  sound: {
    volume: 0.3,
    /**
     * Nivel del conjunto del viento. El libro usa 0,45, pero con los filtros
     * del navegador eso sale casi inaudible (medido); esto es casi el doble, ajustado de oído.
     */
    wind: 0.8,
    /** Viento de la escena (m/s, a la altura de la copa) que cuenta como viento pleno para el sonido. */
    fullWind: 3.2,
    /**
     * Cuánto entra cada voz del viento. En 1 están como en el libro; el
     * parque no tiene edificios ni aberturas, así que es lo primero a bajar.
     */
    // buildings va bajo: el capítulo pide mezclar esa voz "quietly" en la escena.
    voices: { buildings: 0.25, doorways: 0, wires: 1, leaves: 0 },
    /**
     * Las ramitas: bandas de soplo. Cada una va de low a high (Hz) con el
     * viento, lo oye con delay (s) de retraso, está en pan (0 izquierda, 1
     * derecha) y aparece antes cuanto mayor es onset.
     */
    twigs: [
      { low: 240, high: 420, delay: 0.1, pan: 0.3, onset: 0.12 },
      { low: 300, high: 540, delay: 0.5, pan: 0.62, onset: 0.06 },
      { low: 360, high: 610, delay: 0.9, pan: 0.42, onset: 0 },
      { low: 420, high: 700, delay: 1.4, pan: 0.74, onset: 0.04 },
      { low: 270, high: 480, delay: 2.0, pan: 0.2, onset: 0.08 },
    ],
    /** Qué tan angosta es cada banda: 60 es un silbido afinado (el cable del libro), 4 es un soplo. */
    twigQ: 5,
    /** Nivel de cada banda. */
    twigLevel: 0.3,
    /**
     * Pájaros: cada cuánto canta alguno (mínimo y máximo, s) y qué tan fuerte.
     * Cada especie es una grabación; phrases son los fragmentos que se usan
     * (inicio y duración, s) y gain empareja el nivel entre grabaciones.
     */
    birds: {
      every: [6, 24] as const,
      gain: 0.9,
      species: [
        { file: 'audio/zorzal.mp3', gain: 2.2, phrases: [[2, 6], [11, 7], [20, 6], [29, 7]] },
        { file: 'audio/hornero.mp3', gain: 1, phrases: [[0, 4.6], [5.6, 7.6], [42.8, 4.8], [49, 5.6]] },
        { file: 'audio/benteveo.mp3', gain: 1.6, phrases: [[0, 1.5], [2.9, 1.4], [6.1, 1.6], [0, 7.9]] },
      ],
    },
    /** Un perro, muy de tanto en tanto. */
    dog: { every: [110, 320] as const, gain: 0.06 },
  },

  /** Pasando el árbol, al borde izquierdo del sendero y paralelo a él, mirando hacia la derecha. */
  bench: {
    /** Madera barnizada y hierro oscuro. */
    wood: 0xb0652b,
    legs: 0x22241f,
    position: [0.45, 0, -3.5] as const,
    heading: 1.514,
    /** El asiento, para que las flores caigan encima: largo, fondo y altura de su cara de arriba. */
    seat: { length: 1.8, depth: 0.42, height: 0.456 },
  },

  /** Bajo el borde de la copa, a la altura de los ojos, mirando hacia el tronco. */
  camera: {
    /** Campo vertical, en grados. De pie, algo cerrado: acerca el árbol y calma la imagen. */
    fov: 49,
    position: [1.4, 1.58, 5.6] as const,
    target: [-0.5, 2.25, 0] as const,
    /**
     * Punto de vista alternativo: sentado en el banco, que da la espalda al
     * árbol, con la cabeza vuelta hacia la copa. seat y target están en metros
     * respecto del banco (a lo largo, altura, hacia adelante). El campo es más
     * abierto: bajo la copa tienen que entrar las ramas sobre la cabeza.
     */
    seated: { seat: [0.35, 1.2, 0.0] as const, target: [-3.0, 2.5, 1.7] as const, up: 1.0, fov: 62 },
    /** Cuánto mueve la mirada el puntero. Ángulos en radianes, distancias en metros. */
    gaze: {
      /** En un teléfono: cuánto hay que girarlo o inclinarlo (radianes) para llevar la mirada al extremo. */
      tilt: 0.5,
      yaw: 0.16,
      /** Hasta lo más alto de la copa. Sentado bajo el árbol hace falta más: ver seated.up. */
      up: 0.7,
      /** Hasta la alfombra, a un par de pasos. */
      down: 0.6,
      /** Parte del recorrido que se hace cerca del centro: poca, para que la mirada quieta siga quieta. */
      ease: 0.3,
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
