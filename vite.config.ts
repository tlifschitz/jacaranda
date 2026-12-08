import { defineConfig } from 'vite';

// Rutas relativas: la página funciona igual en la raíz de un dominio que en una subcarpeta.
export default defineConfig({ base: './' });
