# Entrega

## Qué se publica
La carpeta **`apps/web/dist`**, completa. Nada más: ni el código, ni `trabajo/`, ni `docs/`.

- Son archivos estáticos. Funciona desde cualquier carpeta de cualquier sitio, sin configurar nada.
- No necesita servidor, llaves ni base de datos.
- Idioma según el navegador; `#en` y `#es` lo eligen. `?work` se conserva en el enlace del encabezado.
- El sitio debe servir por **https**: el dictado no funciona sin eso.

## Cómo se construye
Con Node 22.18 o más nuevo:

1. `npm ci`
2. `npm run check` y `npm run e2e` (los dos en verde)
3. Copiar `apps/web/dist`

`npm run e2e` ya la construye. Para solo construir: `npm run build`.

Después de publicar, abrirla una vez en un celular de verdad y probar tres cosas: que se juegue el ejemplo, tocar una barra y subir un Excel.

## Las 6 mejores escenas para el video
Pantalla de 1366 × 768 o más. Dejar que cada animación termine: dura menos de 2 segundos.

| # | Qué se hace | Qué se ve | Qué demuestra |
|---|---|---|---|
| 1 | Abrir la página sin tocar nada (5 s) | La pregunta se escribe sola, las filas vuelan y forman las barras; la mejor barra devuelve sus 986 filas | La idea completa, sin una palabra |
| 2 | Tocar «¿Qué producto deja menos margen?» | El más vendido es el que menos deja: 16.0 % | Una sorpresa útil para el dueño |
| 3 | Escribir «cuánto gané en octubre» y tocar «Lo que quedó» | Pregunta antes de contestar | No adivina |
| 4 | Tocar «Remodelación» y escribir «¿en alguna obra perdemos plata?» | Una barra bajo cero: la cocina de la panadería, $8,124 | Une facturas y gastos de dos hojas |
| 5 | «Tu archivo» → «Prueba uno desordenado» → contestar la duda | Lo que reparó, fila por fila, y «No sale de este dispositivo» | Lee hojas de verdad y lo cuenta |
| 6 | Tocar «Tu semana» y luego la primera frase | Qué cambió, y la frase se abre en su gráfica con sus filas | El reporte también se puede comprobar |

En inglés son las mismas: «Which product leaves the lowest margin?», «how much did I make in October», «are we losing money on any job?», «Your file», «Your week».
