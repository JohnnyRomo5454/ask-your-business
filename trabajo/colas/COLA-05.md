# Cola 05: De la pregunta al plan, en inglés y español

## Objetivo
Entender cómo pregunta la gente de verdad, y reconocer cuándo no entendió.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. Revisa la **cola 04** como dice `CLAUDE.md`, y corrige antes de seguir.

## Qué hay que construir
- `packages/ask`: la interfaz `Planner` (pregunta, significado de las columnas, idioma, día de referencia y pregunta anterior → plan, aclaración o «no puedo»).
- El intérprete de la demo, con reglas: medidas, tiempos, filtros por valores que existen en los datos, agrupaciones, comparaciones, primeros y últimos.
- Tolerancia: mayúsculas, acentos, errores de tecleo, plurales, y español de varios países (vendí, ventas, plata, facturación, me deben).
- Preguntas que siguen a otra: «¿y en marzo?», «solo las de Ana», «por semana».
- Aclaraciones con 2 o 3 opciones que se tocan, nunca una pregunta abierta.
- «No puedo» útil: dice qué falta en el archivo y ofrece dos preguntas que sí puede contestar.
- Preguntas sugeridas a partir de los datos, que siempre tengan una respuesta interesante.

## Casos que deben tener test
Además de los normales:
- Una lista de evaluación de **300 preguntas** (150 por idioma) con el plan esperado. Incluye 60 que se deben aclarar o rechazar.
- Otras 60 preguntas escritas **después** de terminar las reglas, sin ajustarlas a ellas. Se publica su resultado tal cual.
- Un valor que es también una palabra común («Mayo», «Rosa», «Total»).
- Pedir una predicción, un consejo, algo que no está en el archivo, o escribir una orden en lugar de una pregunta.
- Cambiar de idioma a mitad de la conversación.

## Fuera de alcance
Llamar a una IA real y dibujar.

## Criterios de aceptación
- Cero respuestas equivocadas dichas con seguridad en las 300: ante la duda, aclara.
- 95 % o más de las contestables con el plan exacto.
- El resultado de las 60 nuevas está escrito en `docs/evals.md`, sin maquillarlo.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-06`, sin preguntar.
