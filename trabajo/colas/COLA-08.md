# Cola 08: La demo

## Objetivo
La pantalla que un cliente entiende en cinco segundos. Lee `docs/design.md` entero: manda sobre tu gusto.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. Revisa la **cola 07** como dice `CLAUDE.md`, y corrige antes de seguir.

## Qué hay que construir
- `apps/web`: página estática (Vite), que funciona desde cualquier carpeta, con el trabajo pesado en un worker.
- **Primera pantalla:** la hoja de la cafetería, una pregunta que se escribe sola y las filas que vuelan hasta formar las barras. Un toque y la persona toma el control.
- **Preguntar:** un campo, preguntas sugeridas, aclaraciones que se tocan y preguntas que siguen a otra. Dictado, si el navegador lo permite, avisando que usa su servicio.
- **De dónde salió:** tocar una barra devuelve sus filas a la hoja, marcadas.
- **Tu archivo:** arrastrar o elegir un Excel o CSV. Muestra lo que entendió y las dudas, una por una. Dice claro que no sale del dispositivo.
- Cambiar entre los tres negocios, y el reporte semanal.
- Inglés y español según el navegador, `#en` y `#es`; en el encabezado, «Demo de Johnny Romo» con enlace a `https://johnnyromo5454.github.io/`. Si la dirección trae `?work`, se conserva y no se muestra ningún contacto.
- Sin enlaces al código.

## Casos que deben tener test
Además de los normales:
- Recorrido completo en 390, 820, 1366 y 1920 px, en los dos idiomas, con capturas que **miras** y corriges.
- Teclado, lector de pantalla y `prefers-reduced-motion`. axe sin errores.
- Subir un archivo dañado, uno enorme y uno con HTML en las celdas.
- Un test que falla si la página hace una petición a otro sitio.
- Doble clic, preguntar mientras anima, cambiar de negocio a la mitad y volver atrás.

## Fuera de alcance
Publicar. Johnny y su asistente lo hacen después.

## Criterios de aceptación
- Algo útil en menos de 2 segundos con red de celular simulada; el peso inicial se mide y se anota.
- La animación principal va a 60 fps o baja sola su calidad.
- Escribe tu propia crítica de 10 puntos en el reporte y corrige los 5 más importantes antes de cerrar.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-09`, sin preguntar.
