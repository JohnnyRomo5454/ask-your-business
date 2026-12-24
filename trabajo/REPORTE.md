# Reporte · Cola 02

**Qué se hizo:** `packages/table` lee CSV y XLSX y cuenta cada reparación o duda. `packages/writer` escribe archivos para tests y ejemplos.
**Cómo se comprobó:** 65 archivos hechos por código con su resultado esperado; 3000 tablas desordenadas al azar donde ninguna celda cambia sin aviso; 600 de ida y vuelta; 3000 archivos rotos al azar que nunca lanzan un error; archivos de openpyxl y LibreOffice revisados a mano.
**Velocidad:** 100 000 filas y 7 columnas: CSV 1,1 s, XLSX 2,4 s (límite 5 s).
**Qué falló y se arregló:** fast-check 5 devuelve promesas y sin `await` los tests al azar pasaban sin probar nada. Ahora el lint lo impide. Afectaba a 3 tests de la cola 01, que siguen pasando.
**Dependencia:** fflate (MIT, unos 8 kB, sin dependencias).
**No hace:** `.xls` viejo, dos tablas lado a lado (quedan como una sola), meses sin día.
**Por comprobar:** un XLSX guardado por Excel de escritorio; aquí solo hay openpyxl y LibreOffice.
