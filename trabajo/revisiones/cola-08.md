# Revisión · Cola 08 → CORREGIR (ya corregido)

Casos nuevos: 150 preguntas escritas por alguien que no vio las reglas, cada respuesta revisada contra los datos; 22 ataques (órdenes en las celdas, nombres como `__proto__`, archivos que mienten sobre su tamaño, celdas de dos millones de letras, fórmulas disfrazadas); la misma visita en Firefox y WebKit (el motor de Safari).

| Gravedad | Qué pasaba | Cómo se reproduce | Arreglo |
|---|---|---|---|
| Alta | Ocho preguntas de 150 recibían la respuesta de **otra** pregunta | «who have we paid more, Crew A or Crew B», «how many invoices got paid late», «money that came in from Marlowe»… | Corregidas, con un test por cada una. La cuenta honesta está en `docs/evals.md` |
| Alta | «¿Cuánta gente compró?» contestaba con dinero, y «how many people» con pedidos | tienda, noviembre | Son clientes distintos. Con test |
| Alta | Una pregunta doble contestaba solo la mitad, sin decirlo | «cuántos jugos vendimos y cuánta plata fue» | Pregunta cuál va primero. Con test |
| Media | Las facturas que vencen en diciembre se llamaban facturas «de diciembre, hasta el 10» | obras, «qué facturas vencen este mes» | La frase dice «con vencimiento en», y ya no corta el mes. Con test |
| Media | Un promedio o un «cuántos» que nadie usó se descartaba en silencio | «cuánto gastan en promedio los de…» | Se usa o se dice que no se entendió |
| Media | «Puedo mostrar cada parte» no ofrecía cada parte | cualquier porcentaje del total | Es la primera opción que se toca |
| Baja | En el ejemplo de obras había gastos antes de que empezara la obra | hoja Gastos | Corregido, con test |
| Baja | Una fórmula con signos anchos (＝) salía sin comilla al descargar filas | celda `＝1+1` | Lleva comilla. Con test |
| Baja | Un test de la página medía también el trabajo del propio test, y fallaba en GitHub | archivo de 100,000 filas | Mide solo la página |
