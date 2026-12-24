# Revisión · Cola 01 → CORREGIR (ya corregido)

Casos nuevos probados: número de 61 cifras, `-0`, años 999 y 9999, rango relativo de −4000 años, columna llamada `__proto__`, dos periodos sobre la misma fecha, valores repetidos en un filtro, JSON con `__proto__`.

| Gravedad | Qué pasaba | Cómo se reproduce | Arreglo |
|---|---|---|---|
| Media | Un plan podía pedir «hace 4000 años» y daba una fecha negativa que el resultado no acepta | `relative, year, from: -4000` | Tope de un siglo por unidad, con test |
| Baja | El contrato aceptaba el año 0500 y el calendario no lo leía | rango absoluto desde `0500-01-01` | Mismo límite en los dos lados, con test |

Aviso para las siguientes: una columna puede llamarse `__proto__`; buscar siempre con `Map`, nunca con un objeto.
