# Cola 07: IA real, probada con respuestas grabadas

## Objetivo
Dejar listo el cambio de las reglas por un modelo de verdad, sin llaves ni gastos.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. Revisa la **cola 06** como dice `CLAUDE.md`, y corrige antes de seguir.

## Qué hay que construir
- Un `Planner` con Claude que devuelve el plan con salida estructurada, según la documentación oficial actual. Anota los enlaces.
- Qué se envía, en una sola función que se puede leer y mostrar en pantalla: pregunta, columnas y tipos y, con permiso, valores de categorías. Nunca filas.
- El plan del modelo pasa por la misma validación. Si no es válido, un reintento con el motivo; después, las reglas o una aclaración.
- Tiempos de espera, cancelación, tope de gasto por día y registro sin datos del negocio.
- Un servidor mínimo para guardar la llave, porque nunca va en el navegador. La demo no lo usa.
- `npm run evals -- --planner claude`, que se niega a correr sin llave y con un tope de gasto.

## Casos que deben tener test
Además de los normales:
- Nombres de columnas y categorías con órdenes para el modelo: el plan no cambia y nada sale de más.
- Respuesta cortada, lenta, vacía, con una columna inventada, rechazo del modelo y límite de uso.
- Un test que falla si una fila aparece en lo que se envía.

## Fuera de alcance
Usar una llave real.

## Criterios de aceptación
- Todo se prueba con respuestas hechas a mano según la documentación, y se dice así.
- `docs/ai.md` explica cómo encenderlo y qué falta comprobar con una llave.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-08`, sin preguntar.
