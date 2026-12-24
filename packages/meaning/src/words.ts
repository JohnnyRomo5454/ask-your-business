import type { ColumnType, Role, TableMeaning } from '@ayb/contracts';

/** A name without accents, case or symbols, with the words of "OrderID" apart. */
export function plain(text: string): string {
  return text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}#%]+/gu, ' ')
    .trim();
}

const NUMERIC: readonly ColumnType[] = ['number', 'money'];
const TEXT: readonly ColumnType[] = ['text'];

interface Rule {
  readonly role: Role;
  readonly name: RegExp;
  readonly types: readonly ColumnType[];
}

const word = (body: string): RegExp => new RegExp(`(?:^| )(?:${body})(?: |$)`);

/** The first rule that fits wins, so the precise ones go first. English and Spanish. */
export const RULES: readonly Rule[] = [
  { role: 'due_date', name: word('due|due date|deadline|expires?|expiration|vence|vencimiento|fecha limite'), types: ['date'] },
  { role: 'paid_date', name: word('paid|payment|pago|pagado|pagada|cobro|cobrado|settled'), types: ['date'] },
  { role: 'date', name: word('date|day|when|created|issued|sold|fecha|dia|creado|emision|emitida'), types: ['date'] },
  { role: 'days_late', name: word('days? late|days? overdue|late days?|dias? (?:de )?(?:atraso|retraso|mora|tarde)|atraso|retraso'), types: ['number'] },
  { role: 'hour', name: word('hour|hours|hora|time|at'), types: ['number', 'text'] },
  { role: 'unit_price', name: word('unit (?:price|cost)|price|precio|precio unitario|costo unitario|tarifa|rate|p unit|c u|each|unitario'), types: NUMERIC },
  // Amounts that go with a sale and are not the sale.
  { role: 'number', name: word('tax|taxes|iva|vat|igv|tips?|propinas?|discounts?|descuentos?|shipping|envio|balance|saldo|budget|presupuesto|fees?|comision'), types: NUMERIC },
  { role: 'cost', name: word('costs?|costos?|costes?|cogs'), types: NUMERIC },
  { role: 'paid_amount', name: word('paid|pagado|abonado|abono|cobrado|received|recibido|deposit|anticipo'), types: NUMERIC },
  { role: 'quantity', name: word('qty|quantity|quantities|units?|pieces|pcs|items sold|cantidad|cant|unidades|piezas'), types: ['number'] },
  { role: 'amount', name: word('total|totals|amount|sales?|revenue|income|sum|spent|refund|refunded|value|price paid|importe|monto|ventas?|ingresos?|valor|gasto|reembolso|facturado|facturacion|subtotal'), types: NUMERIC },
  { role: 'contact', name: word('e ?mail|correo|phone|telephone|telefono|tel|movil|celular|mobile|whatsapp'), types: TEXT },
  { role: 'payment_method', name: word('payment method|method|paid with|payment|payment type|metodo(?: de pago)?|forma de pago|medio de pago|pago|pago con'), types: TEXT },
  { role: 'status', name: word('status|state|estado|estatus|situacion|stage|etapa'), types: TEXT },
  { role: 'reason', name: word('reason|motivo|razon(?! social)|causa|why'), types: TEXT },
  { role: 'channel', name: word('channel|canal|source|origen|came from'), types: TEXT },
  { role: 'supplier', name: word('supplier|vendor|proveedor|proveedora'), types: TEXT },
  { role: 'category', name: word('category|plan|membership|membresia|type|kind|group|department|line|family|categoria|tipo|grupo|departamento|linea|familia|rubro|concepto'), types: TEXT },
  { role: 'person', name: word('employee|seller|sold by|staff|sales ?person|rep|cashier|worker|technician|vendedora?|empleado|empleada|stylist|estilista|barber|barbero|doctor|doctora|coach|trainer|entrenadora?|driver|chofer|agent|agente|asesora?|instructora?|teacher|profesora?|barista|cajera?|mesero|mesera|atendio|tecnico|responsable'), types: TEXT },
  { role: 'place', name: word('city|town|location|store|branch|region|country|zone|address|ciudad|sucursal|sede|warehouse|almacen|bodega|tienda|local|pais|zona|provincia|direccion|barrio'), types: TEXT },
  { role: 'note', name: word('notes?|comments?|remarks?|notas?|comentarios?|observacion|observaciones'), types: TEXT },
  { role: 'customer', name: word('customers?|clients?|members?|patients?|students?|guests?|tenants?|socio|socia|miembro|paciente|alumno|alumna|huesped|inquilino|buyer|company|bill to|clientes?|comprador|compradora|empresa|razon social'), types: TEXT },
  { role: 'project', name: word('projects?|obras?|proyectos?|site'), types: TEXT },
  { role: 'product', name: word('products?|items?|article|service|dish|model|treatment|tratamiento|productos?|articulos?|servicio|plato|modelo|prenda'), types: TEXT },
];

/** Numbers that name something: an invoice, an order, a ticket. */
export const ID_NAME = /(?:^| )(?:ids?|#|no|num|number|numero|code|codigo|sku|folio|ref|reference|referencia|invoice|factura|order|pedido|orden|ticket|receipt|recibo|return|devolucion|barcode|serial)(?: |$)|#/;

const TABLES: readonly (readonly [TableMeaning['rowIs'], RegExp])[] = [
  ['return', word('returns?|refunds?|devoluciones|devolucion|reembolsos?')],
  ['payment', word('payments?|pagos?|cobros?|abonos?')],
  ['expense', word('expenses?|costs?|purchases?|bills?|gastos?|compras?|egresos?')],
  ['invoice', word('invoices?|facturas?|billing|facturacion')],
  ['order', word('orders?|pedidos?|ordenes')],
  ['sale', word('sales?|ventas?|tickets?')],
  ['customer', word('customers?|clients?|contacts?|clientes?|contactos?')],
  ['product', word('products?|items?|catalog|inventory|productos?|articulos?|catalogo|inventario')],
  ['project', word('projects?|jobs?|proyectos?|obras?')],
];

export function rowFromName(name: string): TableMeaning['rowIs'] | null {
  const words = plain(name);
  return TABLES.find(([, pattern]) => pattern.test(words))?.[0] ?? null;
}
