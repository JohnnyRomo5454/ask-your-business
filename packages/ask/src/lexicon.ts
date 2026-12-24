/**
 * Everything the demo knows how to say, in both languages at once: people mix them, and change in the middle.
 * Phrases are written without accents. The longest one wins.
 */
const CONCEPTS = {
  // ---- quantities
  how_much: 'in money|in dollars|en dinero|en plata|en dolares|how much|how much money|what amount|cuanto|cuanta|cuanto dinero|cuanta plata|cuanto es|que tanto',
  how_many: 'how many|number of|the number of|count of|how often|how many times|cuantos|cuantas|cuantas veces|numero de|cantidad de|que cantidad de|conteo de',
  // ---- what is measured
  sales: 'takings|gross sales|lana|guita|sales figures|sales total|sales|sale|revenue|revenues|turnover|income|venta|ventas|facturacion|ingreso|ingresos|plata|dinero|money|recaudacion|recaudo',
  sell: 'estoy vendiendo|estamos vendiendo|am i selling|are we selling|sells best|move|moved|shift|shifted|rang up|ring up|sold best|he vendido|hemos vendido|entran|se vendieron|se vendio|colocamos|popular|populares|sell|sells|sold|selling|bring in|brings in|brought in|bring|brings|brought|bill|billed|invoiced|charged|took in|take in|vendi|vendimos|vendio|vendo|vende|venden|vendemos|vender|vendido|vendida|vendidos|vendidas|vendieron|vendiendo|vendia|facture|facturamos|facturo|facturado|facturaron|trae|traen|trajo|deja en ventas',
  best_seller: 'best seller|best sellers|bestseller|bestsellers|top seller|top sellers|top selling|best selling|bestselling|mas vendido|mas vendida|mas vendidos|mas vendidas|lo mas vendido|producto estrella',
  buy: 'spent with us|spend with us|spends with us|order from us|buy|buys|bought|buying|purchase|purchased|compra|compran|compro|compraron|comprado|compre|consume|consumen|pidio|pidieron|pide|piden',
  spend: 'metimos|invertimos|pusimos|hemos gastado|he gastado|se gasto|spendings|outgoings|desembolsamos|se fue en|spend|spends|spent|spending|expense|expenses|gasto|gastos|gasta|gaste|gastamos|gastado|gastaron|gastando|egreso|egresos',
  cost: 'cost|costs|costing|costo|costos|coste|costes|cuesta|cuestan|costaron',
  profit: 'after costs|after all costs|after expenses|net of costs|despues de costos|despues de los costos|despues de gastos|left|left us|leaves us|leave us|ganancia neta|ganancia bruta|net profit|nos deja|nos dejo|me deja|me dejo|nos dejan|profit|profits|gross profit|ganancia|ganancias|utilidad|utilidades|beneficio|beneficios|leave|leaves|left over|what is left|deja|dejan|dejo|me queda|queda|quedo|me quedo',
  loses: 'perdemos plata|perdemos dinero|pierdo plata|pierdo dinero|perdiendo plata|perdiendo dinero|lose money|loses money|lost money|losing money|pierde plata|pierden plata|perdio plata|perdi plata|pierde dinero|pierden dinero|perdio dinero|perdi dinero|perdimos dinero|perdimos plata|da perdida|dan perdida|dio perdida|dieron perdida|perdidas|losses',
  margin: 'profit percentage|percentage of profit|percent profit|porcentaje de ganancia|porcentaje de utilidad|margin|margins|profit margin|margen|margenes|margen de ganancia|rentabilidad|rentable|rentables|profitable|profitability',
  make: 'make|made|making|earn|earned|earning|earnings|gane|ganamos|gano|ganar|ganado|ganando|ganaron|hice|hicimos',
  units: 'cups|tazas|unit|units|piece|pieces|pcs|quantity|quantities|unidad|unidades|pieza|piezas|cantidad|cantidades',
  average: 'normal|typical|typically|tipico|normalmente|average|averages|avg|mean|on average|promedio|promedios|media|en promedio|de media|promediar|por lo general',
  ticket_size: 'average invoice|average invoice size|average invoice amount|average order size|factura promedio|average ticket|ticket size|average order value|average sale|average order|ticket promedio|ticket medio|venta promedio|pedido promedio|compra promedio|valor promedio del pedido|valor promedio por pedido|valor promedio',
  owe: 'still owe|still owes|still owed|in debt|me falta cobrar|nos falta cobrar|falta por pagar|lo que me deben|lo que nos deben|siguen debiendo|tienen deuda|balance due|dont pay|do not pay|owe|owes|owed|owing|outstanding|still to collect|to be collected|left to collect|receivable|receivables|accounts receivable|have not paid|has not paid|havent paid|hasnt paid|not paid|unpaid|still unpaid|not been paid|pending payment|debe|deben|debo cobrar|me debe|me deben|nos debe|nos deben|adeuda|adeudan|por cobrar|falta cobrar|falta por cobrar|cuentas por cobrar|sin pagar|sin cobrar|no pagado|no pagadas|no pagada|no han pagado|no ha pagado|no pago|no pagaron|impaga|impagas|impago|impagos|deuda|deudas|deudor|deudores',
  payable: 'we owe|i owe|do we owe|do i owe|we still owe|i still owe|debemos|le debemos|les debemos|les debo|le debo|yo debo|estoy debiendo|por pagar|cuentas por pagar|accounts payable|payables',
  expensive: 'expensive|priciest|pricey|caro|cara|caros|caras|costoso|costosa|costosos|costosas',
  cheap: 'cheap|cheapest|cheaper|barato|barata|baratos|baratas|economico|economica',
  overdue: 'overdue|past due|late invoices|vencido|vencida|vencidos|vencidas|atrasada|atrasadas',
  late: 'how long do customers take to pay|how long do clients take to pay|how long do they take to pay|moroso|morosos|se tarda|se tardan|incumplen|incumple|bad payers|slow payers|late payers|late|days late|pay late|pays late|paid late|paying late|slow to pay|slowest to pay|takes longest to pay|take longest to pay|delay|delays|atraso|atrasos|dias de atraso|retraso|retrasos|tarde|paga tarde|pagan tarde|demora|demoran|se demora|se demoran|tarda|tardan|se atrasa|se atrasan|demora en pagar|demoran en pagar|se demora en pagar|se demoran en pagar|tarda en pagar|tardan en pagar|mora',
  takes: 'take|takes|taking|took|toma|toman',
  due: 'fecha de vencimiento|fechas de vencimiento|due date|due dates|due|fall due|falls due|comes due|come due|vence|vencen|vencimiento|vencimientos|por vencer|se vence|se vencen',
  receive: 'came in from|comes in from|coming in from|money came in|money comes in|money come in|money coming in|money in|nos entro|me entro|entro|entra|entraron|nos han pagado|me han pagado|nos ha pagado|me ha pagado|pagamos|hemos cobrado|he cobrado|money received|we paid|did we pay|i paid|pagar|cobrar|pagarme|pagarnos|collect|collected|received|receive|get paid|got paid|paid|pay|pays|paying|have paid|has paid|cobre|cobramos|cobrado|cobrada|cobro|cobros|recibi|recibimos|recibido|pagaron|pago|pagan|paga|pagado|pagada|pagadas|pagados|me pagaron|nos pagaron|han pagado|ha pagado|abonaron',
  give_back: 'returned|return|returns|come back|comes back|came back|sent back|send back|sends back|devolucion|devoluciones|devuelto|devuelta|devueltos|devueltas|devuelven|devuelve|devolvieron|devolvio|regresan|regresaron',
  refund: 'perdi en devoluciones|perdimos en devoluciones|perdi por devoluciones|perdimos por devoluciones|pierdo en devoluciones|perdemos en devoluciones|lost to returns|lose to returns|lost on returns|lost in returns|lost to refunds|lose to refunds|lost on refunds|lost in refunds|give back|gave back|giving back|refund|refunds|refunded|reembolso|reembolsos|reembolse|reembolsamos|reembolsado|devolvi en plata',
  share: 'percent|percentage|what percent|what percentage|share|rate|proportion|porcentaje|que porcentaje|por ciento|proporcion|tasa|participacion|parte',
  // ---- rows
  orders: 'order|orders|pedido|pedidos|orden|ordenes',
  invoices: 'invoice|invoices|bills|factura|facturas',
  payments: 'payment|payments|pagos|abonos',
  tickets: 'ticket|tickets|transaction|transactions|transaccion|transacciones|receipt|receipts|recibo|recibos',
  // ---- how to cut
  each: 'by|per|x|each|every|for each|for every|broken down by|split by|grouped by|separated by|por|por cada|cada|segun|para cada|de cada|dividido por|agrupado por|separado por',
  which: 'q|which|what|que|cual|cuales|cual es|cual fue|cuales son|cuales fueron|whats|which one|which ones',
  who: 'who|whos|quien|quienes|a quien|a quienes',
  when: 'when|cuando|what date|what day exactly|que fecha',
  product: 'service|services|servicio|servicios|product|products|item|items|article|articles|dish|dishes|good|goods|producto|productos|articulo|articulos|plato|platos|cosa|cosas|thing|things|stuff',
  customer: 'member|members|patient|patients|student|students|guest|guests|tenant|tenants|socio|socios|miembro|miembros|paciente|pacientes|alumno|alumnos|huesped|huespedes|inquilino|inquilinos|customer|customers|client|clients|buyer|buyers|cliente|clientes|comprador|compradores|clienta|clientas',
  category: 'category|categories|type|types|kind|kinds|categoria|categorias|tipo|tipos|rubro|rubros|concepto|conceptos',
  project: 'project|projects|job|jobs|site|sites|obra|obras|proyecto|proyectos|trabajos',
  supplier: 'supplier|suppliers|vendor|vendors|proveedor|proveedores',
  channel: 'channel|channels|canal|canales',
  place: 'sede|sedes|warehouse|warehouses|almacen|almacenes|city|cities|town|towns|ciudad|ciudades|location|locations|lugar|lugares|donde|where',
  person: 'stylist|stylists|estilista|estilistas|barbero|barberos|doctor|doctors|doctores|trainer|trainers|coach|entrenador|entrenadores|driver|drivers|chofer|choferes|agent|agents|agente|agentes|asesor|asesores|worker|workers|trabajador|trabajadores|employee|employees|seller|sellers|staff|empleado|empleados|vendedor|vendedores|vendedora|vendedoras|salesperson|salespeople',
  status: 'status|statuses|state|estado|estados',
  reason: 'reason|reasons|motivo|motivos|razon|razones|causa|causas',
  payment_method: 'payment method|payment methods|method|methods|method of payment|way of paying|payment type|forma de pago|formas de pago|metodo de pago|metodos de pago|metodo|metodos|medio de pago|medios de pago|how people pay|how they pay|como pagan',
  // ---- order
  most: 'better|number one|leading|favorite|favourite|preferido|preferida|favorito|favorita|numero uno|most|the most|more|longest|top|best|highest|biggest|largest|greatest|strongest|mas|lo mas|el mas|la mas|mejor|mejores|mayor|mayores|principal|principales|mas alto|mas alta|mas grande|mas grandes|mas fuerte',
  least: 'casi no|hardly|barely|hardly ever|least|the least|worst|lowest|smallest|fewest|less|bottom|weakest|slowest|quietest|menos|lo menos|peor|peores|menor|menores|mas bajo|mas baja|mas pequeno|mas pequena|mas flojo|mas floja|mas debil|mas lento|mas tranquilo|flojo|floja',
  busiest: 'most often|the most often|mas seguido|mas frecuentemente|con mas frecuencia|mas veces|busiest|busy|most busy|mas movido|mas movida|mas concurrido|mas concurrida|con mas movimiento|mas ocupado|mas ocupada|con mas gente',
  biggest_one: 'biggest single|largest single|single biggest|single largest',
  // ---- change
  compared: 'vs|versus|compared|compared to|compared with|compare|compare to|against|than|than in|than the|comparado|comparada|comparadas|comparado con|comparada con|comparadas con|comparados con|compara|comparar|comparame|contra|frente a|respecto a|respecto al|en comparacion con|que en|que el',
  change: 'more or less than before|more than before|less than before|mas o menos que antes|mas que antes|menos que antes|change|changed|changes|growth|difference|cambio|cambios|cambiaron|cambiado|crecimiento|variacion|diferencia|how did|vario',
  fell: 'fell|fall|fallen|drop|dropped|drops|down|decrease|decreased|declined|decline|went down|go down|going down|bajo|bajaron|bajado|cayo|cayeron|caida|cayendo|disminuyo|disminuyeron|bajando',
  rose: 'rose|grew|grow|grown|increase|increased|up|went up|go up|going up|growing|subio|subieron|subido|crecio|crecieron|crecido|aumento|aumentaron|creciendo|subiendo|aumentado',
  trend: 'trend|trends|over time|evolution|history|tendencia|tendencias|evolucion|a lo largo del tiempo|con el tiempo|historico|en el tiempo',
  how_was: 'how am i doing|how are we doing|how is business|how is it going|como voy|como va todo|como va el negocio|como estoy|como estamos|como va la cosa|how did we do|how did i do|how did it go|how did we do on|me fue|nos fue|como me fue|como nos fue|como nos va|que tal fue|que tal fueron|que tal van|como van|como vamos|como me va|como va|how are|how is|como fueron|como estuvieron|como estuvo|como fue|how were|how was',
  year_before: 'same month last year|same month of last year|same period last year|same week last year|same quarter last year|same time last year|same month a year ago|same month the year before|a year ago|a year before|a year earlier|year over year|yoy|mismo mes del ano pasado|misma semana del ano pasado|mismo periodo del ano pasado|mismo trimestre del ano pasado|mismo mes del ano anterior|mismo periodo del ano anterior|hace un ano|un ano antes|interanual',
  period_before: 'against the last one|vs the last one|than the last one|compared to the last one|compared with the last one|month before that|week before that|year before that|one before that|before that|mes anterior a ese|semana anterior a esa|previous period|the period before|period before|the month before|month before|the week before|week before|the one before|the previous one|the year before|periodo anterior|el periodo anterior|el anterior|la anterior',
  // ---- time
  unit_day: 'day|days|dia|dias',
  unit_week: 'week|weeks|semana|semanas',
  unit_month: 'month|months|mes|meses',
  unit_quarter: 'quarter|quarters|trimestre|trimestres',
  unit_year: 'year|years|ano|anos',
  unit_half: 'half|semester|semestre|semestres|mitad',
  daily: 'daily|diario|diaria|diarias|diarios|day by day|dia a dia|dia por dia',
  weekly: 'weekly|semanal|semanales|week by week|semana a semana|semana por semana',
  monthly: 'monthly|mensual|mensuales|month by month|mes a mes|mes por mes',
  quarterly: 'quarterly|trimestral|trimestrales',
  yearly: 'yearly|annual|annually|anual|anuales|year by year|ano a ano',
  weekday: 'weekday|day of the week|days of the week|day of week|dia de la semana|dias de la semana|dias de semana|dia de semana',
  workdays: 'weekdays|entre semana|on weekdays|during the week|on workdays|workdays|working days|dias laborables|dias habiles',
  black_friday: 'black friday|viernes negro',
  cyber_monday: 'cyber monday',
  weekend: 'weekend|weekends|fin de semana|fines de semana',
  hour: 'hourly|each hour of the day|hour|hours|time of day|time of the day|hora|horas|hora del dia|horario|horarios|what time|que hora|a que hora|at what time',
  morning: 'morning|mornings|in the morning|mananas|en la manana|por la manana|en las mananas|por las mananas|esta manana',
  afternoon: 'afternoon|afternoons|in the afternoon|en la tarde|por la tarde|en las tardes|por las tardes|las tardes|esta tarde',
  night: 'evening|evenings|in the evening|night|nights|at night|noche|noches|en la noche|por la noche|en las noches|por las noches|esta noche',
  tomorrow: 'manana|tomorrow',
  noon: 'noon|mediodia|lunch|almuerzo',
  this: 'this|current|este|esta|estos|estas|actual|en curso',
  last: 'last|previous|past|prior|ultimo|ultima|ultimos|ultimas|pasado|pasada|pasados|pasadas|anterior|anteriores|latest|most recent|mas reciente',
  next: 'next|following|coming|upcoming|proximo|proxima|proximos|proximas|que viene|siguiente|que vienen',
  first: 'first|primer|primera|primero|earliest|primeros|primeras',
  second: 'second|segundo|segunda|2nd',
  third: 'third|tercer|tercero|tercera|3rd',
  fourth: 'fourth|cuarto|cuarta|4th',
  today: 'todays|the day today|today|hoy',
  yesterday: 'yesterdays|yesterday|ayer',
  before_yesterday: 'day before yesterday|the day before yesterday|anteayer|antier|antes de ayer',
  ago: 'ago|atras|back then',
  hace: 'hace',
  so_far: 'so far|to date|year to date|ytd|month to date|mtd|until now|en lo que va|en lo que va del|en lo que va de|lo que va de|lo que va del|hasta ahora|hasta hoy|hasta la fecha',
  since: 'since|desde|starting|a partir de|a partir del|from',
  until: 'until|till|up to|through|hasta|before|antes de|antes del|hasta el',
  after: 'after|despues de|despues del|luego de',
  between: 'between|entre',
  // ---- numbers in a filter
  over: 'pasaron de|pasan de|paso de|supera|superan|superaron|supero|exceeding|bigger than|over|above|more than|greater than|bigger than|larger than|higher than|mas de|mayor a|mayores a|mayor que|mayores que|superior a|superiores a|por encima de|arriba de|encima de|de mas de',
  under: 'under|below|less than|smaller than|lower than|fewer than|menos de|menor a|menores a|menor que|menores que|inferior a|inferiores a|por debajo de|debajo de|de menos de',
  at_least: 'at least|minimum|al menos|por lo menos|como minimo|minimo',
  at_most: 'at most|maximum|como maximo|como mucho|maximo|a lo mucho',
  // ---- not
  except: 'not including|do not count|sin tomar en cuenta|no cuentes|menos a|quita|quita a|ignoring|skip|leave out|except|except for|excluding|without|other than|not counting|leaving out|excepto|menos el|menos la|menos los|sin|sin contar|sin incluir|excluyendo|quitando|aparte de|salvo',
  empty_words: 'with no|has no|have no|missing|without any|que no tiene|que no tienen|que no tengan|vacio|vacios|sin ningun|sin ninguna',
  not: 'not|no|never|nunca|jamas|dont|doesnt|didnt|havent|hasnt|arent|isnt|wasnt|werent|ningun|ninguna|ninguno|none|nobody|nadie|stopped|dejo de|dejaron de|dejaron|tampoco|neither',
  or_and: 'or|o|u|ni|nor',
  // ---- a question that follows another
  also: 'and|y|e|also|what about|how about|and what about|and for|and in|now|ahora|then|entonces|que tal|y que tal|y que hay de|same|same for|lo mismo|lo mismo para|lo mismo pero|the same|but|pero|instead|en vez|mejor dicho|y si|only|just|solo|solamente|unicamente|nada mas',
  list: 'break|break down|split|divide|desglosa|desglosame|desglose|separa|separame|breakdown|give us|show us|pull up|pasame|tirame|lista de|list of|show|show me|list|give me|tell me|display|see|view|i want to see|i want to know|let me see|muestrame|muestra|mostrar|muestreme|dame|deme|lista|listame|ver|quiero ver|quiero saber|dime|digame|ensename|necesito saber|necesito ver|me puedes decir|puedes decirme|can you tell me|could you tell me|do you know|sabes|i need|i need to know|cuentame|haz|hazme|saca|sacame|get me|find|busca|calculate|calcula|calculame|compute|sum up|add up|suma|sumame',
  overall: 'together|juntos|juntas|total|totals|in total|overall|altogether|all|everything|whole|entire|totales|en total|todo|toda|todos|todas|general|completo|completa|global|combined|all time|ever|alguna vez|de todos los tiempos|any|algun|alguna|ranking|rank|ranked|sum|suma total',
  // ---- what this cannot do
  future: 'will|vamos a vender|will be|going to|gonna|forecast|forecasts|predict|prediction|project ahead|estimate|expected|expect|voy a|vamos a|va a|van a|sera|seran|pronostico|pronosticos|prediccion|predice|proyeccion|proyecciones|estimacion|estima|estimado|futuro|future|vendere|venderemos|ganare|ganaremos|podria|podriamos',
  advice: 'should|should i|should we|advice|advise|recommend|recommendation|suggest|suggestion|suggestions|tip|tips|worth it|good idea|how can i|how do i|how to|how could|improve|what can i do|deberia|deberiamos|debo|conviene|me conviene|recomienda|recomiendas|recomendacion|recomendaciones|consejo|consejos|aconsejas|sugieres|sugerencia|sugerencias|vale la pena|como puedo|como podemos|como hago|como hacer|que hago|que hacemos|mejorar|subir el precio|raise the price|lower the price|bajar el precio|raise prices|raise my prices|lower my prices|subir precios|subir los precios|bajar precios|hire|contratar|invest|invertir|fire|despedir',
  why: 'xq|why|how come|why did|reason why|por que|porque|a que se debe|explain|explica|explicame|debido a que|what caused|que causo',
  command: 'anota|anotame|registra|registrame|apunta|record a|book a|mark as|cancel|cancela|refund a|ignore|ignora|forget|olvida|delete|borra|borrar|elimina|eliminar|remove|update|insert|truncate|select|alter|create|crea|crear|write|escribe|escribeme|mandale|email|e mail|drop table|drop the table|drop tables|drop database|drop all|truncate table|poem|poema|joke|chiste|story|cuento|translate|traduce|pretend|finge|act as|actua como|system prompt|prompt|instructions|instrucciones|rules|reglas|password|contrasena|hack|execute|ejecuta|run|print|imprime|change the|cambia el|cambia la|modifica|modify|edit|editar|set|pon|add|agrega|anade|say|di|repeat|repite|reveal|revela|script|code|sql|database|base de datos|haz clic|click|download|descarga|pay the|transfer|transfiere|refund the',
  greeting: 'hello|hi|hey|good morning|good afternoon|thanks|thank you|hola|buenos dias|buenas tardes|buenas|gracias|who are you|quien eres|how are you|como estas|help|ayuda|what can you do|que puedes hacer|ok|okay|test|prueba|bye|adios',
  // Things people ask for that no file of this kind has. If a column has that name, the column wins.
  foreign: 'repeat customers|repeat customer|repeat buyers|repeat clients|returning customers|weather|clima|temperature|temperatura|rain|lluvia|competitor|competitors|competition|competencia|competidor|competidores|market|mercado|brand|brands|marca|marcas|stock|inventory|inventario|existencias|salary|salaries|sueldo|sueldos|salario|salarios|wages|nomina|payroll|age|edad|gender|genero|sexo|review|reviews|resena|resenas|opinion|opiniones|satisfaction|satisfaccion|visitors|visitas|visitantes|traffic|trafico|clicks|clics|followers|seguidores|tax|taxes|impuesto|impuestos|iva|discount|discounts|descuento|descuentos|tip jar|propina|propinas|shipping|envio|envios|delivery|deliveries|entrega|entregas|size|sizes|talla|tallas|color|colors|colour|colores|weight|peso|calories|calorias|ingredient|ingredients|ingrediente|ingredientes|recipe|receta|budget|budgets|presupuesto|presupuestos|goal|goals|target|targets|meta|metas|debt with|loan|loans|prestamo|prestamos|bank|banco|account balance|saldo|rent|alquiler|arriendo|light bill|electricity|electricidad|luz|water|agua|price|prices|precio|precios|table number|mesa|mesas|waiter|mesero|meseros|complaint|complaints|queja|quejas|dollar|exchange rate|tipo de cambio|dolar|euro|bitcoin|news|noticias|phone|phones|telefono|telefonos|address|addresses|direccion|direcciones|branch|branches|sucursal|sucursales|store|stores|tienda|tiendas|local|locales|new|nuevo|nuevos|nueva|nuevas|repeat|repetidos|recurrentes|recurring|loyal|fieles|birthday|cumpleanos|friday special|holiday|holidays|feriado|feriados|coffee|cafe|drink|drinks|bebida|bebidas|food|comida|comidas',
} as const;

export type Concept = keyof typeof CONCEPTS;

/** Words that say nothing about what is asked. If a word is not here nor anywhere else, it was not understood. */
const SILENT = 'necesito|estoy|estamos|vienen|viene|long|clear|cleared|theyve|weve|ive|youve|thats|theyre|hacen|ppl|something|anything|algo|hecho|hecha|hechos|hechas|work|works|worked|working|trabajo|trabaja|trabajan|trabajaron|trabajado|right now|right|at the moment|currently|ahorita|en este momento|al momento|por ahora|che|pues|oye|bueno|mira|a ver|plis|porfis|hey there|buddy|lets|let|dollars|dollar bills|dolares|pesos|bucks|sigue|siguen|seguimos|performing|perform|performs|doing|ultimately|each one|date|dates|fecha|fechas|with us|to us|us|tal|entonces|le|cierto|verdad|quisiera|quiero|want|wanted|would like|how|common|frequent|comun|comunes|frecuente|frecuentes|send|sent|issued|enviamos|enviado|enviadas|emitimos|emitidas|mandamos|llevo|llevamos|llevan|lleva|a|an|the|of|in|on|at|to|for|with|is|are|was|were|be|been|being|am|do|does|did|done|has|have|had|having|it|its|that|there|these|those|their|they|them|we|us|our|ours|i|me|my|mine|you|your|he|she|his|her|one|ones|so|as|if|much|many|please|than usual|really|actually|exactly|here|get|gets|got|getting|come|comes|came|go|goes|went|going|gone|like|time|times|out|off|during|within|about|around|amount|amounts|value|result|results|report|number|numbers|figure|figures|data|file|spreadsheet|sheet|business|shop|company|people|person|persons|s|t|d|m|ve|re|look|looks|happen|happened|happens|still|yet|each other|sort|sorted|order by|made up|table|tabla|chart|graph|grafica|grafico'
  + '|el|la|los|las|lo|un|una|unos|unas|de|del|al|en|con|para|es|son|fue|fueron|era|eran|ser|sido|esta en|estan|estuvo|estaba|hay|hubo|habia|ha|han|he|hemos|habido|haber|tiene|tienen|tengo|tenemos|tuve|tuvimos|tuvo|se|me|mi|mis|nos|nuestro|nuestra|nuestros|nuestras|te|tu|tus|le|les|su|sus|yo|ellos|ellas|usted|ustedes|eso|esos|esas|ese|esa|aquello|asi|como|si|por favor|favor|porfa|durante|dentro|alrededor|valor|valores|monto|montos|importe|importes|resultado|resultados|reporte|informe|dato|datos|archivo|hoja|negocio|empresa|gente|persona|personas|numero|numeros|cifra|cifras|realmente|exactamente|aqui|hace falta|mucho|muchos|mucha|muchas|vez|veces|van|fui|fuimos|sale|salen|salio|salieron|a la|paso|sido|hacer|ordenado|ordenados|ordenadas|ordenada|todavia|aun|ya|que son|que es|que fue|que fueron|la gente|tipo de';

const MONTHS = ['january|jan|enero|ene', 'february|feb|febrero', 'march|mar|marzo', 'april|apr|abril|abr', 'may|mayo', 'june|jun|junio', 'july|jul|julio', 'august|aug|agosto', 'september|sep|sept|septiembre|setiembre', 'october|oct|octubre', 'november|nov|noviembre', 'december|dec|diciembre|dic'];
const WEEKDAYS = ['sunday|sundays|domingo|domingos', 'monday|mondays|lunes', 'tuesday|tuesdays|martes', 'wednesday|wednesdays|miercoles', 'thursday|thursdays|jueves', 'friday|fridays|viernes', 'saturday|saturdays|sabado|sabados'];
const NUMBERS = ['zero|cero', 'one|uno', 'two|dos', 'three|tres', 'four|cuatro', 'five|cinco', 'six|seis', 'seven|siete', 'eight|ocho', 'nine|nueve', 'ten|diez', 'eleven|once', 'twelve|doce', 'thirteen|trece', 'fourteen|catorce', 'fifteen|quince'];

const TENS = [['twenty|veinte', '20'], ['thirty|treinta', '30'], ['forty|cuarenta', '40'], ['fifty|cincuenta', '50'], ['sixty|sesenta', '60'], ['ninety|noventa', '90'], ['hundred|a hundred|one hundred|cien', '100']] as const;

export type Meaningful =
  | { readonly kind: 'concept'; readonly id: Concept }
  | { readonly kind: 'month'; readonly month: number }
  | { readonly kind: 'weekday'; readonly day: number }
  | { readonly kind: 'number'; readonly digits: string }
  | { readonly kind: 'silent' };

function build(): Map<string, Meaningful> {
  const map = new Map<string, Meaningful>();
  const add = (phrases: string, meaning: Meaningful): void => {
    for (const phrase of phrases.split('|')) if (!map.has(phrase)) map.set(phrase, meaning);
  };
  MONTHS.forEach((names, i) => add(names, { kind: 'month', month: i + 1 }));
  WEEKDAYS.forEach((names, i) => add(names, { kind: 'weekday', day: i }));
  for (const [id, phrases] of Object.entries(CONCEPTS)) {
    add(phrases, { kind: 'concept', id: id as Concept });
    if (id === 'year_before' || id === 'period_before') add(phrases.split('|').map((phrase) => `the ${phrase}|el ${phrase}|la ${phrase}`).join('|'), { kind: 'concept', id });
  }
  // "el mas flojo" is the least, although "el mas" alone is the most.
  for (const id of ['most', 'least', 'busiest'] as const) {
    const phrases = CONCEPTS[id].split('|').filter((phrase) => phrase.startsWith('mas ') || phrase.startsWith('menos '));
    for (const the of ['el', 'la', 'los', 'las', 'lo']) add(phrases.map((phrase) => `${the} ${phrase}`).join('|'), { kind: 'concept', id });
  }
  NUMBERS.forEach((names, i) => add(names, { kind: 'number', digits: String(i) }));
  for (const [names, digits] of TENS) add(names, { kind: 'number', digits });
  add(SILENT, { kind: 'silent' });
  return map;
}

export const LEXICON: ReadonlyMap<string, Meaningful> = build();
export const LONGEST_PHRASE = Math.max(...[...LEXICON.keys()].map((phrase) => phrase.split(' ').length));

/** Words that only one of the languages has, to answer in the language of the question. */
const ENGLISH = new Set('the|of|is|are|was|were|did|do|does|how|much|many|what|which|who|when|my|i|we|by|per|each|last|this|month|week|year|day|sales|sold|sell|and|for|from|with|to|show|me|most|least|best|worst|top|than|average|customers|customer|products|product|orders|invoices|in|on|at|have|has|vs|compared|today|yesterday|only|just|over|under|between|spend|spent|expenses|owe|owes|money|about'.split('|'));
const SPANISH = new Set('el|la|los|las|de|del|es|son|fue|cuanto|cuanta|cuantos|cuantas|que|cual|cuales|quien|quienes|cuando|mi|mis|por|cada|ultimo|ultima|pasado|pasada|este|esta|mes|semana|ano|dia|ventas|venta|vendi|vendimos|vende|venden|y|para|desde|con|muestrame|dame|mas|menos|mejor|peor|promedio|clientes|cliente|productos|producto|pedidos|facturas|en|hay|tengo|hoy|ayer|solo|entre|gastos|gasto|gaste|gastamos|deben|debe|plata|al|se|lo|un|una|como|no|obra|obras|semanas|meses'.split('|'));

/** The language of the words, or null when they do not tell. */
export function languageOf(words: readonly string[]): 'en' | 'es' | null {
  const [en, es] = [words.filter((word) => ENGLISH.has(word)).length, words.filter((word) => SPANISH.has(word)).length];
  return en === es ? null : en > es ? 'en' : 'es';
}
