# Mejoras pendientes

## Suelo

- **Solo las flores jóvenes se mueven con el viento.** A medida que una flor se
  marchita se aplasta y se pega al piso, y el viento ya no debería poder
  arrastrarla. Hoy una flor marchita es hasta tres veces más difícil de mover
  que una fresca (`holdAt` en `src/sim/flowers.ts`), pero una ráfaga fuerte
  todavía puede con ella. Falta un corte firme por edad y que el aplastado se
  vea: hoy la flor marchita se encoge, pero no queda chata contra el suelo.

## Árbol

- **Tronco.** Es un cilindro liso que termina en seco contra el suelo: faltan
  el ensanche de las raíces y una corteza con relieve.
- **Follaje.** El árbol no tiene hojas. El jacarandá florece con poco follaje,
  pero algo de verde plumoso entre los racimos lo haría más reconocible.
- **La copa no se vacía.** Las flores que caen no desaparecen de los racimos.

## Lugar

- **Arboleda del fondo.** Está pintada como una franja de copas redondeadas y
  se lee más como un cerco que como árboles lejanos. Faltan también el lago y
  el sendero rosado de la referencia.
- **Pasto.** Sigue siendo un color pintado sobre un plano, sin briznas.
