# Reporte · Cola 08

**Qué se hizo:** la demo (`apps/web`), una página estática que funciona desde cualquier carpeta. Ejemplo que se juega solo, preguntas, aclaraciones, preguntas que siguen a otra, filas marcadas, tu archivo con sus dudas, tres negocios, reporte semanal, dictado con aviso, inglés y español.

**Cómo se comprobó**
- 36 tests nuevos sin pantalla y 23 en un navegador de verdad (`npm run e2e`): recorrido completo en 390, 820, 1366 y 1920 px en los dos idiomas, con capturas que miré.
- axe sin errores en cada paso, teclado, etiquetas para lector de pantalla y sin movimiento si la persona lo pide.
- Archivo dañado, vacío, enorme (44 MB se rechaza; 100,000 filas responden sin congelar la página) y con HTML y fórmulas en las celdas.
- Un test falla si la página llama a otro sitio. Además, la propia página se lo prohíbe al navegador.

**Medidas (en esta máquina)**
- Red de celular lenta simulada y procesador 4 veces más lento: la hoja se ve en **1.0 a 1.6 s**. Límite del test: 2 s.
- Peso inicial: **73 kB** comprimidos. El cálculo (113 kB) llega después.
- Animación: 60 fps, también con el procesador 4 veces más lento. Con 6 veces, algún cuadro tarda. Si tres cuadros van lentos, vuela la mitad de las filas.

**Qué falló y se arregló**
- Preguntar o abrir «Tu archivo» mientras cargaba otro negocio dejaba la pantalla con un archivo y el cálculo con otro. Era lo más grave. Ahora hay tests con respuestas que llegan en desorden.
- Al cambiar de negocio, la hoja podía quedarse vacía.
- «Volver» recordaba una pregunta que nunca se contestó.
- «Esta semana comparado con la pasada» no se entendía.

**Mi crítica, 10 puntos.** Los 5 primeros están arreglados.
1. ✅ Nada decía que las barras se tocan. Ahora hay una línea que desaparece cuando ya lo hiciste.
2. ✅ «Feb 26» parecía un día. Ahora el año va completo, una sola vez.
3. ✅ Los números de la escala tapaban las barras. Tienen su propio lugar.
4. ✅ La marca de «antes» no se explicaba y se perdía dentro de la barra.
5. ✅ En el celular, las barras de un año eran muy delgadas para el dedo.
6. En una duda («¿A es lo mismo que B?») la hoja no lleva a esas filas.
7. En el celular solo se ven 4 filas de la hoja y no se puede agrandar.
8. La lista para corregir una columna es larga y no tiene buscador.
9. El reporte se descarga como página para imprimir, no como PDF.
10. Para una persona sin sonido ni ejemplo previo, «Tu semana» no explica qué es hasta que se toca.

**Dependencias nuevas:** Preact (MIT, unos 5 kB; mantener a mano hoja, respuesta y dudas a la vez es donde nacen los errores). Solo para desarrollo: Vite (MIT), Playwright (Apache-2.0), axe (MPL-2.0). `package.json` obliga una sola versión de `playwright-core`, porque axe traía otra.

**Por comprobar:** el dictado con una voz real (el navegador de pruebas no escucha), Safari y Firefox, y un celular de verdad.

**Avisos:** ninguno.
