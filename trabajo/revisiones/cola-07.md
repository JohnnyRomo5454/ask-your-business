# Revisión · Cola 07 → CORREGIR (ya corregido)

Casos nuevos: seguir una conversación sobre un cliente, un costo imposible en la respuesta, 20 hojas con nombres larguísimos, servidor detrás de un proxy, la página que se cierra a la mitad.

| Gravedad | Qué pasaba | Cómo se reproduce | Arreglo |
|---|---|---|---|
| Alta | El nombre de un cliente salía dentro del plan anterior, aunque la persona nunca lo hubiera escrito | preguntar por un cliente y luego «¿y este mes?» | Viaja como «kept 1» y el dispositivo lo devuelve a su lugar. Con test |
| Alta | Una respuesta con un costo que no es un número dejaba el tope de gasto abierto para siempre | `usage` con texto | Cuenta como el máximo. Con test |
| Baja | Detrás de un proxy todos los visitantes comparten el mismo límite por minuto | cualquier proxy | Anotado en `docs/ai.md` |
