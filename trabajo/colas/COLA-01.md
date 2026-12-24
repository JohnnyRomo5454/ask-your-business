# Cola 01: Base del repo y contratos

## Objetivo
Dejar el esqueleto y el idioma común de todos los paquetes. Lo que salga mal aquí se paga en las ocho colas siguientes.

## Antes de empezar
1. Lee `CLAUDE.md` y sigue «Al empezar».
2. No hay cola anterior que revisar.

## Qué hay que construir
- Monorepo con npm workspaces y los paquetes de `docs/architecture.md`, cada uno con su `package.json` y su entrada pública.
- `npm run check` (tipos, lint, tests) y CI en GitHub Actions con las acciones fijadas a un commit.
- Regla de lint que impide importar entre paquetes del mismo nivel, y usar DOM o red en `packages/`. Con test.
- `packages/contracts`: esquemas Zod y tipos de `Dataset`, `Issue`, `Meaning`, `Plan`, `Result` y `Answer`, con ejemplos válidos e inválidos de cada uno.
- Números exactos: suma, resta, comparación, promedio y razón sobre enteros con escala, y la única función de redondeo.
- Fechas sin zona horaria: día, semana (inicio configurable), mes, trimestre y año, con el día de referencia siempre por parámetro.

## Casos que deben tener test
Además de los normales:
- `0.1 + 0.2`, montos negativos, columnas con escalas distintas y sumas por encima de `Number.MAX_SAFE_INTEGER`.
- Promedio que no es exacto, división entre cero y razón sin denominador.
- 29 de febrero, semana que cruza el año, y «mes pasado» visto desde el 31 de marzo.
- Un plan con una columna repetida, tres agrupaciones o un campo desconocido se rechaza.

## Fuera de alcance
Leer archivos, interpretar preguntas y pantallas.

## Criterios de aceptación
- Todo contrato tiene tests de lo que acepta y de lo que rechaza.
- La regla de dependencias falla cuando se rompe a propósito.
- `npm run check` en verde, y lo de las colas anteriores sigue funcionando.

## Cierre
Sigue «Al terminar» de `CLAUDE.md`. Empieza enseguida `COLA-02`, sin preguntar.
