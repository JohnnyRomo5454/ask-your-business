# Reporte · Cola 01

**Qué se hizo:** monorepo, `npm run check`, CI, regla de dependencias, contratos y números y fechas exactos.
**Cómo se comprobó:** 111 tests. Las fechas se comparan una por una con el reloj de JavaScript durante 400 años; la regla de dependencias se rompe a propósito en cada paquete.
**Qué falló:** nada pendiente.
**Decisiones:** los números exactos van en `packages/exact` porque `contracts` no puede tener lógica. El plan acepta restas (ganancia, lo que deben) y día de la semana. Anotado en `docs/decisions.md`.
**Dependencias nuevas:** zod (MIT, contratos), fflate (MIT, 8 kB, descomprimir). De desarrollo: typescript 6.0.3 (typescript-eslint aún no acepta la 7), eslint, vitest, fast-check.
**Por comprobar:** nada.
