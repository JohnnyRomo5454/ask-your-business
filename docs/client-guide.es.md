# Del Excel de un cliente a respuestas en las que confía

[English](client-guide.md) · **Español**

Las cuentas son iguales para todos. Lo que cambia de un negocio a otro son sus archivos, sus palabras y, si quiere preguntar libremente, una IA real.

## 1. Qué preguntar

| Pregunta | Qué decide |
|---|---|
| Uno o dos archivos tal como los usas, con los nombres de personas cambiados | Si se leen bien, antes que nada |
| Las 10 preguntas que más te haces | Las primeras pruebas, y si alcanzan las reglas |
| La respuesta correcta de esas 10, de donde la sacas hoy | Cómo saber que funciona |
| ¿Cómo llamas a las cosas: obras o proyectos, socios o clientes? | Las palabras que hay que agregar |
| ¿Vas a hacer esas preguntas, o cualquiera? | [Una IA real](ai.md), o no |
| ¿Quién la va a ver, y pueden salir los archivos de la computadora? | Solo una página, o un servidor |

## 2. De lo que pide a dónde va

| El cliente pide | Es | Dónde |
|---|---|---|
| Su nombre y sus colores | Dos archivos | `apps/web/src/text.ts`, `apps/web/src/style.css` |
| Una columna que no se reconoció | Una palabra en una lista | `packages/meaning/src/words.ts` |
| Otra forma de decir algo | Una palabra en una lista | `packages/ask/src/lexicon.ts` |
| Una cuenta que no existe | Una medida nueva, en el motor y en su comprobación | `packages/contracts/src/plan.ts`, `packages/engine` |
| Preguntar lo que sea, con sus palabras | Una IA real en lugar de las reglas, con su llave y su tope de gasto | [Encender una IA real](ai.md) |
| Leer de un sistema y no de un archivo | Algo que entregue el mismo `Dataset` | `packages/contracts/src/dataset.ts` |
| Guardar archivos, o cuentas para un equipo | No está incluido: necesita un servidor con base de datos | Un proyecto aparte |

## 3. El orden que funciona

1. **Abre sus archivos** en la página. Anota qué se leyó mal y qué dudas muestra. Ningún archivo sale de la computadora.
2. **Haz las 10 preguntas** y compara con las respuestas en las que confía. Un número distinto se investiga antes de seguir: a veces el equivocado es el de antes.
3. **Escribe esas preguntas como pruebas**, en `packages/ask/test/evals`. Desde ahí, cada cambio avisa si empeoró algo.
4. **Decide sobre la IA** con ese resultado en la mano. Si se enciende, primero se mide: `npm run evals -- --planner claude --dollars 1`.
5. **Publica** la carpeta `apps/web/dist`. Funciona en cualquier alojamiento de páginas y en cualquier carpeta.
6. **Deja por escrito** qué contesta, qué no, y a quién avisar cuando un número no cuadra.

## 4. Antes de decir que está listo

- Las 10 preguntas dan el número correcto, y al tocar cada barra salen las filas correctas.
- Su archivo real se abre en un celular.
- Sabe que una pregunta que no se entiende recibe un «no», y nunca una adivinanza.
- `npm run check` y `npm run e2e` pasan.
