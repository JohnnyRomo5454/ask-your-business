# Revisión · Cola 06 → CORREGIR (ya corregido)

4 archivos nuevos (gimnasio, dos monedas con errores, libro de movimientos con negativos, una sola fila) y 21 preguntas.

| Gravedad | Qué pasaba | Cómo se reproduce | Arreglo |
|---|---|---|---|
| Media | De ganar a perder decía «105.6 % menos», que no significa nada | semana con −50 tras una de 900 | Se dice la diferencia. Con test |
| Media | Un libro de movimientos (alquiler, comisiones) contestaba «Vendiste…» | hoja `Date, Account, Amount` | «Amount suma…». Con test |
| Baja | El eje decía `€2.5` | montos menores de 10 | `€2.50`. Con test |

Nota: esta revisión se hizo después de escribir el código de la cola 07 y antes de cerrarla.
