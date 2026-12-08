# Jacaranda

Una experiencia contemplativa para el navegador: las flores de un jacarandá cayendo en un parque de Buenos Aires, una tarde de noviembre.

![Las flores cayendo bajo el jacarandá](docs/jacaranda.gif)

No hay nada que hacer. Las flores se desprenden, el viento cambia, el suelo se va cubriendo de violeta y la copa queda más rala con las horas. Se puede mirar unos segundos o dejarla abierta: el tiempo pasa igual.

El porqué está en [VISION.md](VISION.md).

## Cómo mirar

- Mover el puntero mueve la mirada, de lo alto de la copa a la alfombra.
- El sonido empieza con el primer movimiento. La tecla `M` lo apaga y lo prende.

Algunas variantes se eligen en la dirección de la página:

| Parámetro | Qué hace |
|---|---|
| `?view=bench` | Mirar sentado en el banco |
| `?seed=N` | Repetir una visita: la misma semilla da la misma historia |
| `?mute=1` | Entrar sin sonido |

## Cómo está hecho

Todo se genera con código: el árbol, las flores, el viento, el suelo, la corteza y el sonido del viento. Lo único grabado son los pájaros.

- **Un solo viento.** El mismo campo mueve las ramas, las flores en el aire, las flores en el suelo, el pasto y el sonido.
- **Cada flor es una flor.** Las que caen son las que estaban en la copa y dejan su lugar vacío; se sueltan más de las ramas finas y de afuera.
- **El suelo recuerda.** Las flores se acumulan, envejecen, se marchitan y desaparecen. Al entrar ya hay un pasado.
- **Simulación y dibujo separados.** `src/sim` no sabe nada de gráficos; `src/render` solo lee el estado del mundo; `src/art/direction.ts` reúne los parámetros de dirección artística; `src/audio` hace el sonido.

Está hecho con [Three.js](https://threejs.org/), [Vite](https://vite.dev/) y TypeScript.

## Correrlo

```sh
npm install
npm run dev      # servidor de desarrollo
npm run build    # deja la página lista en dist/
```

## Fuentes y créditos

Todo lo que se consultó está en [SOURCES.md](SOURCES.md).

El sonido del viento sigue la escena de viento de *Designing Sound*, de Andy Farnell (MIT Press).

Los cantos de pájaros son grabaciones de Wikimedia Commons:

- Zorzal colorado (*Turdus rufiventris*): Icoeng, CC0.
- Hornero (*Furnarius rufus*): Zimbres, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- Benteveo (*Pitangus sulphuratus*): Eurico Zimbres, [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/).

Los enlaces a los originales y los cambios que se les hicieron están en [public/audio/CREDITS.md](public/audio/CREDITS.md).

## Licencia

El código es de uso libre bajo la licencia [MIT](LICENSE).

No entran en esa licencia las grabaciones de pájaros, que conservan las suyas (ver arriba), ni la captura de Google Street View en `references/`, que es de Google y está solo como referencia.
