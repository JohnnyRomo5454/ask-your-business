# Cola 02: Leer Excel y CSV desordenados

## Objetivo
Que un archivo real, mal hecho, entre bien; y que todo lo dudoso quede dicho.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. Revisa la **cola 01** como dice `CLAUDE.md`, y corrige antes de seguir.

## Qué hay que construir
- CSV: separador, comillas, saltos de línea dentro de una celda, BOM, UTF-8 y Windows-1252.
- XLSX: varias hojas, fechas de Excel (sistemas 1900 y 1904), celdas combinadas, valores guardados de fórmulas, filas y columnas ocultas. Elige una librería mantenida o escribe el lector mínimo, y justifica la elección con su licencia y su peso.
- Encontrar la tabla dentro de la hoja: títulos arriba, filas vacías, encabezado en la fila 4, notas al final y filas de «Total», que no se suman dos veces.
- Tipos por columna: texto, número, dinero con moneda, porcentaje, fecha y sí/no. Formatos `1,234.50`, `1.234,50`, `(120)`, `$`, `US$`, `€`, `CAD`.
- Fechas ambiguas: si la columna lo aclara, se usa y se explica; si no, queda la duda con sus dos lecturas.
- Una lista de `Issue` con hoja, fila original, qué se encontró y qué se hizo.
- Límites: tamaño, filas, columnas y zip que se infla. Cada límite tiene un mensaje claro.

## Casos que deben tener test
Además de los normales:
- Encabezados repetidos, vacíos o con espacios; columnas sin nombre.
- Una columna de dinero con un «pendiente» en medio, y una con dos monedas.
- Códigos que parecen números (`00123`, teléfonos, códigos postales) siguen siendo texto.
- Celdas que empiezan con `=`, `+`, `-` o `@`, y celdas con HTML o con órdenes para una IA.
- Archivo vacío, solo encabezado, XLSX dañado, con contraseña, un `.xls` viejo y una imagen con otro nombre.
- 100 000 filas en menos de 5 segundos en la CI.

## Fuera de alcance
Decidir qué significa cada columna.

## Criterios de aceptación
- Al menos 40 archivos de prueba hechos por código, cada uno con lo que debe salir.
- Prueba con azar controlado: escribir una tabla, leerla y obtener lo mismo.
- Ninguna celda cambia o se pierde sin su `Issue`.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-03`, sin preguntar.
