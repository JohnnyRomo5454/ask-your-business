# Reporte · Cola 09 (la última)

**Qué se hizo:** revisión de la cola 08, auditoría como cliente, como ingeniero y como atacante, README en dos idiomas con imagen real, `trabajo/FINAL.md` y `trabajo/ENTREGA.md`.

**Cómo se comprobó**
- **Clon limpio**, siguiendo solo el README: instalar, `check` (543 tests), demo, evaluaciones y recorrido en el navegador (25). Todo en verde, y en GitHub también.
- **150 preguntas nuevas** (30 por negocio, y 20 más por negocio después de corregir), escritas por alguien que no vio las reglas. Comparé cada respuesta con el número calculado aparte sobre los datos.
- **22 ataques nuevos** convertidos en tests: órdenes en celdas y columnas, `__proto__`, archivos que mienten, celdas de dos millones de letras, fórmulas disfrazadas.
- **Todo el historial**: sin llaves, sin correos reales, sin teléfonos, sin nombres de clientes ni de otros proyectos.
- Los números de los README están atados al repo por un test: si cambian, el test falla.

**Qué falló y se arregló:** la tabla completa está en `trabajo/revisiones/cola-08.md`. Lo grave: 8 de las 150 preguntas recibían la respuesta de otra pregunta. Además:
- En las gráficas con pérdidas, la línea gruesa estaba abajo y no en el cero.
- La demo en modo de desarrollo se quejaba, porque la página se prohíbe toda conexión. La publicada no cambia.

**Qué queda abierto (ninguno de gravedad alta)**
- **Entender preguntas libres es lo débil**: entre 29 % y 69 % de las nuevas, y 8 de 210 mal contestadas la primera vez. Las encontradas están corregidas; puede haber otras. La respuesta siempre dice qué midió, y eso ayuda a notarlo.
- No dice porcentajes del total, ni algunos días de la semana, ni dos cosas a la vez.
- Los puntos 6 a 10 de mi crítica de la pantalla: la duda no lleva a sus filas, en el celular se ven pocas filas, la lista de columnas no tiene buscador, el reporte no es PDF, «Tu semana» no se explica antes de tocarla.

**Por comprobar:** la IA con una llave real, el dictado con una voz real, un celular de verdad (también iPhone), Excel abriendo las filas descargadas, y archivos de un cliente real.

**Solo depende de Johnny:** publicar `apps/web/dist` (pasos en `trabajo/ENTREGA.md`) y decidir si se prueba la IA real.

**Avisos:** ninguno.
