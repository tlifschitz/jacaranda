/**
 * Dirección artística como datos. Nada de esto afecta la simulación.
 * Colores en sRGB (hex); el renderer los pasa a lineal.
 */
export const art = {
  /**
   * Sol bajo de tarde, de costado y algo a contraluz: las corolas se encienden
   * al trasluz y la sombra de la copa cruza el suelo que se ve.
   */
  /** rays: cuánto se ven los rayos de sol en el aire (0 = sin rayos). disc: si el sol mismo se ve en el cielo. */
  sun: { azimuth: -3.0, elevation: 0.75, color: 0xffd9a6, intensity: 1.75, rays: 0, disc: 0 },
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

  /**
   * Los otros jacarandás del parque: fotos de otros árboles paradas sobre el
   * pasto. Cada uno: x, z (m) y tamaño respecto del protagonista. Empiezan a
   * media distancia y se alejan; algunos quedan a los costados y detrás.
   */
  grove: {
    trees: [
      [-7.5, -11, 0.8], [10, -16, 1.05], [-13.5, -21, 1.15], [20, -22, 0.9], [-4.5, -26, 0.75], [13.5, -29, 1.2],
      [-21, -14, 1.0], [3, -41, 0.85], [-11, -37, 1.25], [28.5, -37.5, 0.95], [-25.5, -32, 0.8], [21, -45, 1.1],
      [-34.5, -23, 1.15], [30, -60, 1.2], [23, -65, 0.9], [-17, 4.5, 1.0], [19, 3, 0.85], [-9, 19, 1.15],
      [11, 22, 0.95], [-23, 23, 1.1], [26, 16.5, 0.8],
    ] as [number, number, number][],
    /**
     * Los árboles que posan para las fotos. Ninguno es el protagonista y cada uno
     * tiene otra figura: alto y angosto, bajo y abierto, parejo, ladeado. Ninguno de tronco largo.
     */
    models: [
      { seed: 311, lean: 0.05, trunk: 5, arms: 2, spread: 0.72, rise: 1.3 },
      { seed: 9127, lean: 0.3, trunk: 3, arms: 4, spread: 1.3, rise: 0.75 },
      { seed: 4405, lean: 0.12, trunk: 4, arms: 3, spread: 1.0, rise: 0.95 },
      { seed: 2718, lean: 0.36, trunk: 5, arms: 2, spread: 1.12, rise: 1.1 },
    ],
    /** Lado de cada foto, en píxeles. */
    resolution: 768,
    /** Color del aire que se interpone con la distancia, y cuánto vela a los más lejanos (0 a 1). */
    haze: 0xa9b8b0,
    veil: 0,
    /**
     * Flores que se ven caer de los árboles hasta esta distancia de quien mira (m):
     * cuántas lleva cada árbol en reserva y cada cuántos segundos cae cada una.
     * No se acumulan: desaparecen al tocar el piso.
     */
    falling: { within: 48, perTree: 14, every: [9, 34] as const, speed: 1.5, size: 0.05 },
    /** Violeta de las flores caídas, visto de lejos. */
    petals: 0x8571cc,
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
    /** Más bancos a lo largo del sendero: a qué distancia (z) y de qué lado (1 derecha, -1 izquierda), mirando al sendero. */
    others: [[-13, 1], [-23, -1], [-34, 1], [10, 1]] as [number, number][],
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

/**
 * Atardecer: lo que cambia respecto de la tarde. El sol baja hasta quedar
 * detrás de la copa, de frente a quien mira; la luz se vuelve naranja, las
 * sombras largas y azuladas, y los rayos se ven en el aire entre las ramas.
 */
export const sunset = {
  sun: { azimuth: -2.25, elevation: 0.3, color: 0xffcb94, intensity: 1.75, rays: 0.4, disc: 1 },
  sky: { color: 0x9cb0de, intensity: 0.6 },
  bounce: { color: 0x858652, intensity: 0.3 },
  backdrop: { top: 0x5085c9, horizon: 0xe4dccc, glow: 0xffdcae, trees: 0x3b5231, treesFar: 0x93a098, city: 0xbec0bc },
  ground: { far: 0xb2b7a3, lake: 0xc0c9cc },
  grove: { haze: 0xb2b7a3 },
};
