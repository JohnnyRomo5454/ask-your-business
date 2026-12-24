# Revisión · Cola 05 → CORREGIR (ya corregido)

Se probó con 4 archivos que no son los de ejemplo: un gimnasio, un salón de belleza, un inventario y unas horas de trabajo. 32 preguntas, 15 fallaban (siempre diciendo que no podía, nunca con un número equivocado).

| Gravedad | Qué pasaba | Cómo se reproduce | Arreglo |
|---|---|---|---|
| Alta | Las columnas propias de un archivo chocaban con palabras de las reglas: «tips by stylist» contestaba que no da consejos, y «horas por empleado» buscaba la hora del día | hoja con `Tip` u `Horas` | El nombre de la columna gana. Con test |
| Media | Un archivo con precio por fila y sin total no contestaba nada de dinero | salón: `Service, Price` | Sin cantidad, el precio es el monto. Con test |
| Media | Socio, paciente, estilista, sede y otros no se reconocían | gimnasio | Más vocabulario. Con test |
| Media | «most expensive» se corregía a «expenses» | salón | Palabra propia, y menos tolerancia a dos errores. Con test |
| Baja | Un archivo de otro tipo no tenía preguntas sugeridas | horas | Se arman con sus columnas. Con test |
