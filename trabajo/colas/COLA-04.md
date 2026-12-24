# Cola 04: Motor de cálculo con sus filas

## Objetivo
Ejecutar un plan sin equivocarse nunca, y saber de dónde salió cada número.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. Revisa la **cola 03** como dice `CLAUDE.md`, y corrige antes de seguir.

## Qué hay que construir
- `packages/engine`: validar el plan contra las tablas y ejecutarlo: medidas, filtros, tiempos, grupos, comparación, orden, límite y uniones.
- Cada celda del resultado lleva los ids de sus filas. Una razón lleva las de arriba y las de abajo.
- Vacíos: se cuentan aparte y se dice cuántos quedaron fuera.
- Periodos sin datos aparecen en cero en una serie; un periodo incompleto se marca como incompleto.
- Dos monedas no se suman: se devuelve una por moneda, o el motivo.
- Rapidez: índice por columna cuando compense, medido antes y después.

## Casos que deben tener test
Además de los normales:
- **El árbitro:** cada plan se traduce también a SQL y se ejecuta en PGlite (solo en los tests). Los dos resultados tienen que ser idénticos. Al menos 2 000 planes al azar con semilla, sobre los tres negocios y sobre tablas al azar.
- Las filas de cada celda, sumadas a mano, dan la celda.
- La suma de los grupos es el total, salvo cuando la medida no se puede sumar.
- Empates al ordenar, límite mayor que los grupos, cero filas y una sola fila.
- Comparar con el mes anterior cuando el mes va por la mitad.

## Fuera de alcance
Entender preguntas.

## Criterios de aceptación
- 0 diferencias con el árbitro.
- Una pregunta sobre 100 000 filas tarda menos de 300 ms en la CI.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-05`, sin preguntar.
