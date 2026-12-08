# Mejoras pendientes

## Suelo

- **Que el aplastado se vea.** Las flores viejas ya quedan pegadas al piso y
  el viento no las mueve, pero al marchitarse solo se encogen: no quedan
  chatas contra el suelo.
- **Titileo en el borde de la sombra.** Las flores del suelo que quedan justo
  en el borde de la sombra del árbol titilan cuando la sombra se mece.

- **Borde de la alfombra demasiado definido.** El colchón de flores termina
  casi en una línea alrededor del árbol. Debería difuminarse: cada vez menos
  flores, más raleadas, a medida que se aleja del tronco. La causa es que el
  pasado resumido (`layPast` en `src/sim/world.ts`) corre cada flor una
  distancia corta y muy pareja desde su racimo; falta una cola larga de
  flores que el viento lleva lejos.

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
