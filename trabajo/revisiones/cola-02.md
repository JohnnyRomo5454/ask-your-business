# Revisión · Cola 02 → CORREGIR (ya corregido)

24 archivos nuevos que la cola no probó: saltos de línea solo con CR, meses como encabezado, títulos con comas en un archivo con `;`, tarjetas, notación `1E+05`, promedio al final, entre otros.

| Gravedad | Qué pasaba | Cómo se reproduce | Arreglo |
|---|---|---|---|
| Alta | El último cliente, si solo tenía nombre, se dejaba fuera como «nota» (se avisaba, pero no estaba bien) | `Luis,,` al final | Solo es nota si hay una fila vacía antes. Con test |
| Alta | Un subtotal sin nombre en medio de la hoja se sumaba dos veces | fila `,,11` bajo 5 y 6 | Se reconoce por la suma. Con test |
| Media | Meses de Excel como encabezado: la tabla se quedaba sin nombres | encabezado con formato `mmm-yy` | El encabezado puede ser una fecha. Con test |
| Baja | `$ -` (cero de contabilidad) quedaba sin valor | CSV exportado de Excel | Se lee como 0 y se dice. Con test |

Sin cambios: una columna llamada «Order» con números enteros se toma como número de pedido, no como cantidad.
