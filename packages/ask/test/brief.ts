import type { Filter, GroupBy, Measure, Plan, Reply } from '@ayb/contracts';

/** Short names for the columns of the three businesses, the same in both languages. */
const ALIASES: Record<string, string> = {
  'sales.date': 'date', 'sales.hour': 'hour', 'sales.product': 'product', 'sales.category': 'category', 'sales.quantity': 'qty', 'sales.total': 'total', 'sales.cost': 'cost', 'sales.paid_with': 'pay', 'sales.ticket': 'ticket', sales: 'sales',
  'ventas.fecha': 'date', 'ventas.hora': 'hour', 'ventas.producto': 'product', 'ventas.categoria': 'category', 'ventas.cantidad': 'qty', 'ventas.total': 'total', 'ventas.costo': 'cost', 'ventas.forma_de_pago': 'pay', 'ventas.ticket': 'ticket', ventas: 'sales',
  'projects.project': 'proj.project', 'projects.client': 'proj.client', 'projects.start': 'proj.start', projects: 'proj',
  'obras.obra': 'proj.project', 'obras.cliente': 'proj.client', 'obras.fecha_de_inicio': 'proj.start', obras: 'proj',
  'invoices.invoice': 'inv.no', 'invoices.date': 'inv.date', 'invoices.project': 'inv.project', 'invoices.client': 'inv.client', 'invoices.amount': 'inv.amount', 'invoices.due_date': 'inv.due', 'invoices.status': 'inv.status', 'invoices.days_late': 'inv.late', invoices: 'inv',
  'facturas.factura': 'inv.no', 'facturas.fecha': 'inv.date', 'facturas.obra': 'inv.project', 'facturas.cliente': 'inv.client', 'facturas.monto': 'inv.amount', 'facturas.vencimiento': 'inv.due', 'facturas.estado': 'inv.status', 'facturas.dias_de_atraso': 'inv.late', facturas: 'inv',
  'payments.date': 'pay.date', 'payments.invoice': 'pay.no', 'payments.amount': 'pay.amount', 'payments.method': 'pay.method', payments: 'pay',
  'pagos.fecha': 'pay.date', 'pagos.factura': 'pay.no', 'pagos.monto': 'pay.amount', 'pagos.forma_de_pago': 'pay.method', pagos: 'pay',
  'expenses.date': 'exp.date', 'expenses.project': 'exp.project', 'expenses.category': 'exp.category', 'expenses.supplier': 'exp.supplier', 'expenses.amount': 'exp.amount', expenses: 'exp',
  'gastos.fecha': 'exp.date', 'gastos.obra': 'exp.project', 'gastos.categoria': 'exp.category', 'gastos.proveedor': 'exp.supplier', 'gastos.monto': 'exp.amount', gastos: 'exp',
  'orders.order': 'ord.no', 'orders.date': 'ord.date', 'orders.customer': 'ord.customer', 'orders.product': 'ord.product', 'orders.category': 'ord.category', 'orders.quantity': 'ord.qty', 'orders.total': 'ord.total', 'orders.channel': 'ord.channel', orders: 'ord',
  'pedidos.pedido': 'ord.no', 'pedidos.fecha': 'ord.date', 'pedidos.cliente': 'ord.customer', 'pedidos.producto': 'ord.product', 'pedidos.categoria': 'ord.category', 'pedidos.cantidad': 'ord.qty', 'pedidos.total': 'ord.total', 'pedidos.canal': 'ord.channel', pedidos: 'ord',
  'returns.date': 'ret.date', 'returns.order': 'ret.order', 'returns.reason': 'ret.reason', 'returns.refund': 'ret.refund', returns: 'ret',
  'devoluciones.fecha': 'ret.date', 'devoluciones.pedido': 'ret.order', 'devoluciones.motivo': 'ret.reason', 'devoluciones.reembolso': 'ret.refund', devoluciones: 'ret',
  'customers.name': 'cus.name', 'customers.city': 'cus.city', 'customers.customer_since': 'cus.since', 'customers.email': 'cus.email', customers: 'cus',
  'clientes.nombre': 'cus.name', 'clientes.ciudad': 'cus.city', 'clientes.cliente_desde': 'cus.since', 'clientes.correo': 'cus.email', clientes: 'cus',
};
const short = (ref: string): string => ALIASES[ref] ?? ref;

function measure(one: Measure): string {
  switch (one.op) {
    case 'count': return `count ${short(one.table)}`;
    case 'share': return `share ${measure(one.of)}`;
    case 'difference': return `(${measure(one.left)} - ${measure(one.right)})`;
    case 'ratio': return `${measure(one.top)} / ${measure(one.bottom)}`;
    default: return `${one.op} ${short(one.column)}`;
  }
}
function filter(one: Filter): string {
  const not = one.not ? 'not ' : '';
  switch (one.op) {
    case 'equals': return `${not}${short(one.column)}=${String(one.value)}`;
    case 'one_of': return `${not}${short(one.column)}=${[...one.values].map(String).sort().join('|')}`;
    case 'contains': return `${not}${short(one.column)}~${one.text}`;
    case 'between': return `${not}${short(one.column)} ${one.min ?? ''}..${one.max ?? ''}`;
    case 'weekday': return `${not}${short(one.column)} on ${[...one.days].sort().join('')}`;
    case 'empty': return `${not}${short(one.column)} empty`;
  }
}
function group(one: GroupBy): string {
  return `${short(one.column)}${one.by === 'period' && one.second ? `+${short(one.second)}` : ''}${one.by === 'period' ? `:${one.period}` : one.by === 'weekday' ? ':weekday' : ''}`;
}

/** A plan in one line, to compare it at a glance. What the engine does anyway is not written. */
export function brief(plan: Plan): string {
  const [first] = plan.groupBy;
  const usual = first?.by === 'column' ? 'value desc' : 'group asc';
  const sort = plan.sort ? `${plan.sort.by} ${plan.sort.direction}` : usual;
  const time = plan.time && `time ${short(plan.time.column)}${plan.time.second ? `+${short(plan.time.second)}` : ''} ${plan.time.range.kind === 'relative' ? `${plan.time.range.unit} ${plan.time.range.from}..${plan.time.range.to}` : `${plan.time.range.from}..${plan.time.range.to}`}`;
  return [
    measure(plan.measure),
    plan.groupBy.length > 0 && `by ${plan.groupBy.map(group).join(', ')}`,
    plan.filters.length > 0 && `where ${plan.filters.map(filter).sort().join(' & ')}`,
    time,
    plan.compare && `vs ${plan.compare}`,
    first && sort !== usual && `sort ${sort}`,
    plan.limit !== null && `limit ${plan.limit}`,
    plan.shown,
  ].filter(Boolean).join('; ');
}

/** The whole reply in one line. */
export function briefReply(reply: Reply): string {
  if (reply.kind === 'plan') return brief(reply.plan);
  if (reply.kind === 'cannot') return `cannot ${reply.reason}`;
  return `ask ${reply.choices.map((choice) => `{${brief(choice.plan)}}`).join(' ')}`;
}

