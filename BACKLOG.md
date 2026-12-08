# Mejoras pendientes

## Suelo

- **Solo las flores jóvenes se mueven con el viento.** A medida que una flor se
  marchita se aplasta y se pega al piso, y el viento ya no debería poder
  arrastrarla. Hoy una flor marchita es hasta tres veces más difícil de mover
  que una fresca (`holdAt` en `src/sim/flowers.ts`), pero una ráfaga fuerte
  todavía puede con ella. Falta un corte firme por edad y que el aplastado se
  vea: hoy la flor marchita se encoge, pero no queda chata contra el suelo.
