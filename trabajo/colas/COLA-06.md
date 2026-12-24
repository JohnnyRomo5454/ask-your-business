# Cola 06: Respuesta, gráfica y reporte semanal

## Objetivo
Que el resultado se entienda en dos segundos.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. Revisa la **cola 05** como dice `CLAUDE.md`, y corrige antes de seguir.

## Qué hay que construir
- `packages/answer`: la frase que contesta primero, en inglés y español, con plantillas. Todo número sale del `Result`.
- Qué gráfica usar: barras, línea, un solo número con su comparación, o lista. Por regla, con su motivo. Nunca pastel.
- La gráfica como datos (posiciones, escalas, marcas y etiquetas), sin DOM, para poder probarla y animarla.
- Avisos honestos junto a la respuesta: «12 filas sin fecha quedaron fuera», «diciembre va por la mitad».
- Reporte semanal: 5 cosas que cambiaron y por qué (qué grupo explica el cambio), sin inventar causas.
- Descargar: el reporte listo para imprimir y las filas en CSV, con las celdas peligrosas neutralizadas.

## Casos que deben tener test
Además de los normales:
- Un test que busca todos los números de cada frase y comprueba que están en el resultado.
- Singular y plural, montos enormes, negativos, cero y porcentajes sobre cero.
- Etiquetas largas, 1 barra, 60 barras y valores casi iguales. El eje de las barras empieza en cero.
- Una semana sin ventas.

## Fuera de alcance
La pantalla.

## Criterios de aceptación
- Ninguna frase dice algo que los datos no demuestran.
- El reporte de los tres negocios encuentra sus historias escondidas.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-07`, sin preguntar.
