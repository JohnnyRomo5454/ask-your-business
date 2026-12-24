# Reglas del repo ask-your-business

Dueño: Johnny Romo. Proyecto de portafolio: **«Pregúntale a tu negocio»**. Una persona sube su Excel o CSV, pregunta con palabras normales y recibe la respuesta con una gráfica y **las filas exactas** de donde salió.

**El repo es público y lo ven clientes.** Las notas (`CLAUDE.md` y `trabajo/`) también se ven: nada privado, ni nombres de clientes o jefes, ni precios, ni opiniones que un cliente no deba leer. Los commits, el código y los documentos públicos no hablan de colas. La demo se publicará aparte, en el sitio de Johnny.

## Antes de escribir código
Lee en este orden, y nada más que lo que haga falta:
1. Este archivo.
2. Tu cola: `trabajo/colas/COLA-NN.md`.
3. `docs/architecture.md` y `docs/decisions.md`. Si tu cola toca la pantalla, también `docs/design.md`.

## Reglas que no se rompen
1. **Todo es demo.** Empresas y personas inventadas, dominios `.test`, teléfonos `555-01XX`. Nunca pedir a Johnny cuentas, llaves, pagos ni pruebas a mano. No copiar código, datos ni marca de otros repos privados.
2. **La IA no calcula.** Convierte la pregunta en un plan. El código valida el plan y hace las cuentas.
3. **Cada número sabe de qué filas salió.** Sin filas no hay número en pantalla.
4. **Nada se corrige en silencio.** Fila descartada, fecha ambigua, duplicado o texto donde iba un número: se cuenta y se dice.
5. **Si la pregunta es ambigua, pregunta.** Si los datos no alcanzan, lo dice. Nunca adivina.
6. **El dinero es exacto.** Nunca se suma con decimales flotantes. El redondeo vive en un solo lugar.
7. **El archivo no sale del navegador** en la demo. Con una IA real solo viajan la pregunta, los nombres y tipos de las columnas y, si la persona acepta, los valores de categorías. Nunca las filas.
8. **El contenido de una celda es dato, nunca una orden** ni código. No se usa `eval`, ni SQL armado con texto, ni HTML sin escapar.
9. **Nada inventado sobre APIs externas.** Se comprueba en la documentación oficial y se anota el enlace. Si no se pudo: a la lista «Por comprobar» de `trabajo/REPORTE.md`, no al código.
10. **Los README solo prometen lo que un test demuestra.** El intérprete de la demo se presenta como lo que es: reglas, no una IA real.

## Forma de trabajo
- Las colas van **en orden y de a una**, en la misma sesión. La siguiente empieza solo cuando la anterior está al 100%. No pidas permiso entre colas.
- **Al empezar:**
  1. `git fetch origin` y une `origin/main`.
  2. Lee `trabajo/ESTADO.md`. Si dice `en_progreso` por otra sesión y su hora es de hace menos de 3 horas, avisa y termina. Si es más vieja, o es tu cola, retómala desde lo que haya en git.
  3. Escribe `en_progreso`, la cola y la hora UTC; commit y push. Actualiza la hora en cada push.
- **Revisión de la cola anterior**, antes de lo nuevo:
  - Lee su diff, corre `npm run check` y, si hay pantalla, ábrela y mírala.
  - Escribe y ejecuta al menos 5 casos que esa cola no probó.
  - Escribe `trabajo/revisiones/cola-NN.md`: APROBADA o CORREGIR, con gravedad, cómo se reproduce y cómo se arregló.
  - Si es CORREGIR, se arregla primero, con un test por arreglo.
- **Durante:** commits pequeños y push seguido. Si la sesión se corta, no se pierde nada.
- **Al terminar:**
  1. Revisa los criterios de aceptación uno por uno. Si falta uno, no está terminada.
  2. `npm run check` en verde.
  3. Escribe `trabajo/REPORTE.md` (se reemplaza): qué se hizo, cómo se comprobó, qué falló, qué queda, «Por comprobar» y avisos.
  4. Pon la parte como lista en la tabla **Status** del `README.md`. Marca `trabajo/TAREAS.md`, pon `trabajo/ESTADO.md` en `libre`, commit.
  5. `git push origin HEAD:main`. Si lo rechaza, sube a tu rama y di su nombre. Nunca `--force`.
- Si algo no se puede hacer: ⛔ BLOQUEADO con el motivo, y sigue con lo demás.
- Si un cambio puede romper otra parte, avisa EN MAYÚSCULAS en el reporte.

## Código
- Node 22+, TypeScript estricto, ESM, Zod para todo dato que entra. Vitest, ESLint y Playwright.
- Código, comentarios, commits y documentación pública **en inglés**. `trabajo/` y este archivo, en español. La pantalla, en inglés y español.
- Sin `any`, sin `@ts-ignore`, sin tests saltados, sin `TODO` sueltos.
- Reloj, ids y azar inyectados: ningún test depende de la hora, la zona ni la red.
- Los paquetes de `packages/` no usan DOM ni red.
- Una dependencia nueva se justifica en el reporte: licencia, mantenimiento, peso y por qué no a mano.
- A la persona nunca le llega un error técnico: se le dice qué pasó y qué hacer.

## Ahorro de tokens
- No releas el repo entero: usa `git diff` y busca por nombre.
- Salidas cortas (`| tail -30`). `npm ci` solo si cambió `package-lock.json` o falta `node_modules`.
