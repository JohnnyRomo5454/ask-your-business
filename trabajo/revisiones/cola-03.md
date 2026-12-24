# Revisión · Cola 03 → CORREGIR (ya corregido)

11 archivos nuevos: pagos sin facturas, estados de EE. UU., contactos, pivote por meses, columnas `__proto__` y `constructor`, dos columnas de cliente, entre otros.

| Gravedad | Qué pasaba | Cómo se reproduce | Arreglo |
|---|---|---|---|
| Alta | Proveedores «X» e «Y» se leían como sí/no y uno se perdía (con aviso) | columna con `X` y `Y` | Una letra sola solo es sí/no si también está la otra. Con test |
| Media | Una hoja «Contactos» no se unía con los clientes | hoja `Contacts` con `Name` | Reconocida como clientes. Con test |
| Media | «State» con CA y TX se tomaba como estado del pedido | columna `State` | Dos mayúsculas son un lugar. Con test |
| Baja | Entre `PAGADO` y `Pagado` proponía quedarse con el de mayúsculas | empate de usos | Gana el mejor escrito. Con test |
