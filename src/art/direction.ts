/**
 * Dirección artística como datos. Nada de esto afecta la simulación.
 * Colores en sRGB (hex); el renderer los pasa a lineal.
 */
export const art = {
  /** Sol bajo de tarde, algo a contraluz: las corolas se encienden al trasluz. */
  sun: { azimuth: -2.2, elevation: 0.5, color: 0xffe2b8, intensity: 1.55 },
  sky: { color: 0xa9c0de, intensity: 0.75 },
  bounce: { color: 0x8f7a58, intensity: 0.35 },

  /** Provisorio hasta el paso 5: cielo despejado de tarde. */
  backdrop: { top: 0x4f86cf, horizon: 0xdce6ea },
  /** Pasto verde de noviembre con manchones de tierra; a lo lejos se funde con el aire. */
  ground: { grass: 0x66783f, grassLight: 0x848f50, dirt: 0x8f8162, far: 0xdce6ea },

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

  camera: { fov: 42, position: [0.3, 1.58, 3.1] as const, target: [0, 1.2, -1.6] as const },
};
export type Art = typeof art;
