# Reporte · Cola 05

**Qué se hizo:** `packages/ask`: entiende preguntas en inglés y español con reglas, pide aclarar con 2 o 3 opciones, sigue la conversación y sugiere preguntas.
**Cómo se comprobó:**
- 307 preguntas con su plan exacto: 241 de 241 contestables, 66 de 66 que había que aclarar o rechazar, 0 equivocadas dichas con seguridad.
- 60 preguntas nuevas, escritas después por otra sesión que no vio las reglas. Primera corrida, sin tocar nada: **33 de 48 (69 %)** y 11 de 12, con 0 equivocadas. Está en `docs/evals.md`.
- Unas 150 preguntas raras más, revisadas a mano; los errores encontrados quedaron como tests.
- Todos los planes se ejecutan de verdad en el motor.
**Qué falló y se arregló:** «clientes con más de $500» filtraba ventas y no clientes; «cuánto debemos» contestaba lo que nos deben; «break sales down» se leía como pan. Ahora se rechazan o se entienden bien.
**No hace:** porcentajes del total, solo algunos días de la semana, lo que no pasó, límites por grupo.
**Por comprobar:** cómo pregunta un cliente real.
