# Reporte · Cola 04

**Qué se hizo:** `packages/engine` valida y ejecuta planes; cada valor lleva sus filas.
**Cómo se comprobó:** 2500 planes al azar (900 en los tres negocios, 1600 en 40 pares de tablas raras) contra Postgres en los tests: 0 diferencias en totales, grupos y números de fila. Se rompió el motor a propósito de 4 formas y el árbitro lo detectó siempre.
**Velocidad:** 100 000 filas: 40 a 110 ms la primera vez (límite 300).
**Qué falló y se arregló:** al comparar un periodo que aún no llega, todas las filas anteriores caían en el primer día.
**Dependencia:** `@electric-sql/pglite` (Apache-2.0), solo en tests.
**Por comprobar:** la velocidad en un celular real.
