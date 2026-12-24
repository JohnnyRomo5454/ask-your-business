# Cola 03: Entender las columnas, y tres negocios de ejemplo

## Objetivo
Saber cuál columna es la fecha, cuál el dinero y cuál el cliente, y tener datos buenos para la demo.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. Revisa la **cola 02** como dice `CLAUDE.md`, y corrige antes de seguir.

## Qué hay que construir
- `packages/meaning`: papel de cada columna (fecha, monto, costo, cantidad, cliente, producto, categoría, estado, vencimiento, pagado…), con confianza y motivo, por nombre en inglés o español y por contenido.
- Uniones entre hojas por columnas que coinciden, con cuántas filas quedan sin pareja. Una unión que multiplica filas se rechaza.
- Correcciones de la persona («esta es la fecha de pago») que mandan sobre lo detectado y se pueden deshacer.
- Tres negocios inventados, generados por código con semilla fija, en inglés y español: **una cafetería** (ventas por producto y hora), **una empresa de remodelación** (facturas, pagos, gastos por obra) y **una tienda en línea** (pedidos, devoluciones, clientes). Un año de datos cada uno.
- En cada negocio, 4 historias escondidas que la demo pueda descubrir, por ejemplo: un producto que se vende mucho y deja poco, un cliente que siempre paga tarde. Documentadas en `docs/samples.md` con sus números exactos.
- Una versión desordenada de cada archivo, como lo tendría un negocio de verdad.

## Casos que deben tener test
Además de los normales:
- Dos columnas de fecha y dos de dinero en la misma tabla.
- Nombres engañosos: «Total» que es cantidad, «Date» con texto, «ID» numérico.
- Hoja de clientes con repetidos escritos distinto (`ACME Inc`, `Acme inc.`): se propone juntarlos, no se juntan solos.
- Los datos no contienen nombres, marcas ni correos reales.

## Fuera de alcance
Preguntas y pantallas.

## Criterios de aceptación
- Los tres negocios, limpios y desordenados, se entienden bien sin ayuda, o preguntan solo lo que de verdad es dudoso.
- Las historias escondidas se comprueban con tests.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-04`, sin preguntar.
