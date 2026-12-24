# Reporte · Cola 07

**Qué se hizo:** `createModelPlanner` (Claude en lugar de las reglas), la función única que decide qué se envía, un servidor mínimo con tope de gasto por día y `npm run evals`.
**Cómo se comprobó:** con respuestas **escritas a mano** según la documentación, nunca con una llave: rechazo, cortada, vacía, lenta, columna inventada, límite de uso, llave mala, cancelación. Un test busca cada celda de los tres negocios en lo que se envía. Órdenes dentro de nombres de columnas no cambian nada ni sacan nada.
**Qué falló y se arregló:** nada en esta cola; lo de la revisión está en `trabajo/revisiones/cola-06.md`.
**Por comprobar (hace falta una llave):** que la API acepte el esquema completo, que `effort` y `format` funcionen juntos, cuánto acierta, cuánto tarda y cuánto cuesta. Lista en `docs/ai.md`.
**Solo depende de Johnny:** decidir si algún día se usa una llave real. La demo no la necesita.
