# Pregúntale a tu negocio

[English](README.md) · **Español**

Sube una hoja de cálculo, pregunta con palabras normales y mira la respuesta con las filas exactas de donde salió.

**[Prueba la demo](https://johnnyromo5454.github.io/ask/#es)**

![Arriba una pregunta, a la derecha las barras que la contestan, y a la izquierda la hoja con las 986 filas de la primera barra marcadas](docs/images/demo-es.png)

Hay tres negocios inventados listos para preguntar: una cafetería, una empresa de remodelación y una tienda en línea. O usa tu propio archivo de Excel o CSV: no sale de tu navegador.

## Qué hace

- **Lee hojas de verdad.** Títulos encima de la tabla, encabezados repetidos, totales en medio, fechas escritas de varias formas, precios como texto. Todo lo que repara o deja fuera, lo dice.
- **Pregunta cuando hay una duda.** ¿`03/04/2026` es marzo o abril? ¿«Marlowe dental» y «Marlowe Dental LLC» son el mismo cliente?
- **Contesta en español y en inglés**, con una frase, una gráfica y los avisos que hacen falta para confiar.
- **Muestra de dónde salió cada número.** Toca una barra y sus filas quedan marcadas en la hoja. Las puedes descargar.
- **Cuenta qué cambió en tu semana**, solo con hechos: nunca inventa una causa.

## Cómo se prueba cada promesa

| Promesa | Cómo se prueba |
|---|---|
| Los números están bien | 2,500 preguntas al azar las contesta también una base de datos Postgres de verdad, y el total, los grupos y las filas tienen que ser iguales. No se acepta ninguna diferencia |
| Cada número conoce sus filas | Cada valor lleva el número de sus filas. Sumarlas a mano tiene que dar lo mismo |
| Nada se repara en silencio | 70 archivos difíciles, cada uno con la lista exacta de avisos que debe dar |
| No contesta otra pregunta | 313 preguntas con su respuesta exacta. Con 349 que nunca había visto, contestó mal 9 la primera vez; [la cuenta completa está aquí](docs/evals.md) (en inglés) |
| Ninguna frase inventa un número | Cada número de cada frase tiene que estar en el resultado del cálculo |
| Tu archivo se queda contigo | Un test falla si la página llama a otro sitio, y la propia página se lo prohíbe al navegador |
| Funciona para todos | El recorrido completo en un navegador de verdad, en 4 tamaños y 2 idiomas: teclado, textos para lector de pantalla, menos movimiento, y ningún error de accesibilidad encontrado por axe |
| Un archivo malicioso no hace daño | Bombas zip, fórmulas, HTML y órdenes escritas en las celdas, nombres que rompen JavaScript, archivos que mienten sobre su tamaño |

Abre en menos de 2 segundos con una red de celular lenta simulada, con menos de 120 kB.

## Qué no hace

- **No es un chatbot.** La demo entiende las preguntas con reglas escritas para ella. Conoce muchas formas de preguntar, no todas, y lo dice cuando no entiende.
- **Una IA real está lista y nunca se ha usado.** La pieza que pone a Claude en lugar de las reglas está escrita y probada con respuestas hechas a mano, sin una llave real. La IA solo convertiría la pregunta en un plan: nunca ve tus filas ni hace cuentas. [Cómo funciona](docs/ai.md) (en inglés).
- No compara dos grupos de días ni contesta dos preguntas a la vez.
- No predice, no da consejos y no explica por qué.
- No guarda tu archivo ni tus preguntas. Al cerrar la página, desaparecen.
- Está probada en Chromium, con una visita corta en Firefox y WebKit. Falta probarla en un celular de verdad, y el dictado con una voz real.

## Cómo usarla

Hace falta Node 22.18 o más nuevo.

```sh
npm ci
npm run dev      # la demo, en http://localhost:5173
npm run check    # tipos, reglas del código y tests
npm run evals    # qué tan bien entiende las preguntas
npm run build    # la página para publicar, en apps/web/dist
npm run e2e      # el recorrido en un navegador (antes: npx playwright install chromium)
```

## Ajustarlo a un negocio

Las cuentas son las mismas para todos. Lo que cambia son los archivos, las palabras y, si quieren preguntar con libertad, un modelo de IA real.

| | |
|---|---|
| Una palabra en una lista | Una columna con otro nombre, otra forma de decir algo |
| Dos archivos | Su nombre y sus colores |
| Un trabajo aparte | Una cuenta que no existe, un sistema en vez de un archivo, un modelo real con un límite de dinero |
| No incluido | Guardar archivos y cuentas para un equipo: hace falta un servidor con base de datos |

La [guía para clientes](docs/client-guide.es.md) va del Excel de un cliente a respuestas en las que confía, y dice en qué archivo va cada cosa. La documentación técnica está en inglés, en [`docs`](docs).

## Contrátame

Construyo herramientas como esta para tu negocio, con tus archivos y tus palabras.

**[Contáctame](https://johnnyromo5454.github.io/#hire-es)**

---

© 2026 Johnny Romo. Todos los derechos reservados. Puedes leer y ejecutar este repositorio para evaluar mi trabajo; cualquier otro uso necesita permiso. Todas las empresas, personas y direcciones son inventadas.
