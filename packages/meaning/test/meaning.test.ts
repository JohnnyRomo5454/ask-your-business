import { Meaning, type Correction, type Dataset, type Role } from '@ayb/contracts';
import { readFile } from '@ayb/table';
import { writeXlsx, type XlsxCell } from '@ayb/writer';
import { describe, expect, it } from 'vitest';
import { applyMerges, understand } from '../src/index.ts';

type Rows = (string | number | null)[][];
/** Sheets written as plain rows. A text such as 2026-01-05 is a date. */
function data(sheets: Record<string, Rows>): Dataset {
  const cell = (value: string | number | null): XlsxCell => (typeof value === 'number' ? { number: String(value) } : value);
  const outcome = readFile(writeXlsx(Object.entries(sheets).map(([name, rows]) => ({ name, rows: rows.map((row) => row.map(cell)) }))), 'test.xlsx');
  if (!outcome.ok) throw new Error(outcome.problem);
  return outcome.data;
}
function roles(sheets: Record<string, Rows>, corrections: Correction[] = []): Record<string, Role> {
  const meaning = understand(data(sheets), corrections);
  expect(Meaning.safeParse(meaning).error).toBeUndefined();
  return Object.fromEntries(meaning.columns.map((column) => [column.ref, column.role]));
}

describe('what each column is', () => {
  it('knows the usual names in English and Spanish', () => {
    expect(roles({ Data: [['Invoice No', 'Issued', 'Due', 'Client', 'Seller', 'Qty', 'Unit price', 'Tax', 'Total', 'State', 'Comments'], ['A-1', '2026-01-05', '2026-02-05', 'Ana', 'Leo', 2, '$5.00', '$1.00', '$11.00', 'Open', 'Call before noon']] })).toEqual({
      'data.invoice_no': 'id', 'data.issued': 'date', 'data.due': 'due_date', 'data.client': 'customer', 'data.seller': 'person', 'data.qty': 'quantity',
      'data.unit_price': 'unit_price', 'data.tax': 'number', 'data.total': 'amount', 'data.state': 'status', 'data.comments': 'note',
    });
    expect(roles({ Datos: [['Nº Factura', 'Fecha de emisión', 'Fecha de vencimiento', 'Fecha de pago', 'Razón social', 'Artículo', 'Cantidad', 'Importe', 'Ciudad', 'Teléfono', 'Vendedora'], ['A-1', '2026-01-05', '2026-02-05', '2026-02-01', 'Ana', 'Silla', 2, '€11.00', 'Quito', '555-0101', 'Eva']] })).toEqual({
      'datos.nº_factura': 'id', 'datos.fecha_de_emision': 'date', 'datos.fecha_de_vencimiento': 'due_date', 'datos.fecha_de_pago': 'paid_date', 'datos.razon_social': 'customer', 'datos.articulo': 'product',
      'datos.cantidad': 'quantity', 'datos.importe': 'amount', 'datos.ciudad': 'place', 'datos.telefono': 'contact', 'datos.vendedora': 'person',
    });
  });

  it('is not fooled by the name', () => {
    // "Total" is how many, "Date" is words, "ID" is a number.
    const found = roles({ Things: [['ID', 'Date', 'Item', 'Total', 'Price'], [1001, 'next week', 'Mug', 3, '$12.00'], [1002, 'soon', 'Tray', 1, '$30.00'], [1003, 'late', 'Hook', 2, '$8.00']] });
    expect(found).toMatchObject({ 'things.id': 'id', 'things.total': 'quantity', 'things.price': 'unit_price' });
    expect(found['things.date']).not.toBe('date');
  });

  it('tells a state of the country from the state of an invoice', () => {
    expect(roles({ A: [['State', 'Total'], ['CA', 5], ['TX', 6]], B: [['State', 'Total'], ['Paid', 5], ['Open', 6]] })).toMatchObject({ 'a.state': 'place', 'b.state': 'status' });
  });

  it('looks at the content when the name says nothing', () => {
    const rows: Rows = [['A1', 'B1', 'C1', 'D1'], ...Array.from({ length: 12 }, (_, i): (string | number)[] => [`2026-01-${String(i + 10)}`, `$${i + 1}.50`, i % 2 ? 'Hot' : 'Cold', `x${i}@mail.test`])];
    const meaning = understand(data({ Sheet: rows }));
    expect(meaning.columns.map((column) => [column.role, column.confidence, column.why])).toEqual([['date', 'medium', 'content'], ['amount', 'low', 'content'], ['category', 'low', 'content'], ['contact', 'medium', 'content']]);
    expect(meaning.columns[2]?.others.length).toBeGreaterThan(0);
  });
});

describe('two candidates', () => {
  const rows: Rows = [['Order date', 'Delivery date', 'Item', 'Wholesale amount', 'Retail amount'], ['2026-01-05', '2026-01-09', 'Mug', '$5.00', '$9.00'], ['2026-01-06', '2026-01-11', 'Tray', '$7.00', '$12.00']];

  it('asks which date and which amount', () => {
    const meaning = understand(data({ Orders: rows }));
    expect(meaning.doubts.map((doubt) => [doubt.id, doubt.columns])).toEqual([
      ['main_date:orders', ['orders.order_date', 'orders.delivery_date']],
      ['main_amount:orders', ['orders.wholesale_amount', 'orders.retail_amount']],
    ]);
  });

  it('obeys the answer, and forgets it when it is taken back', () => {
    const table = data({ Orders: rows });
    const answers: Correction[] = [{ kind: 'main_date', table: 'orders', column: 'orders.delivery_date' }, { kind: 'main_amount', table: 'orders', column: 'orders.retail_amount' }];
    const told = understand(table, answers);
    expect(told.doubts).toEqual([]);
    expect(told.tables[0]).toMatchObject({ mainDate: 'orders.delivery_date', mainAmount: 'orders.retail_amount' });
    expect(understand(table, [])).toEqual(understand(table));
  });

  it('does not ask when the names already tell', () => {
    const meaning = understand(data({ Invoices: [['Date', 'Due date', 'Paid on', 'Subtotal', 'Tax', 'Total'], ['2026-01-05', '2026-02-05', '2026-02-01', '$10.00', '$1.00', '$11.00']] }));
    expect(meaning.doubts).toEqual([]);
    expect(meaning.tables[0]).toMatchObject({ rowIs: 'invoice', mainDate: 'invoices.date', mainAmount: 'invoices.total' });
  });
});

describe('what the person says', () => {
  it('wins over what was found, and moves the main date with it', () => {
    const table = data({ Jobs: [['When', 'Item', 'Total'], ['2026-01-05', 'Mug', '$5.00']] });
    expect(understand(table).tables[0]?.mainDate).toBe('jobs.when');
    const told = understand(table, [{ kind: 'role', column: 'jobs.when', role: 'paid_date' }, { kind: 'role', column: 'jobs.item', role: 'customer' }]);
    expect(told.columns.slice(0, 2)).toEqual([
      { ref: 'jobs.when', role: 'paid_date', confidence: 'person', why: 'person', others: [] },
      { ref: 'jobs.item', role: 'customer', confidence: 'person', why: 'person', others: [] },
    ]);
  });

  it('ignores a correction about a column of another file', () => {
    const table = data({ Jobs: [['When', 'Total'], ['2026-01-05', '$5.00']] });
    expect(understand(table, [{ kind: 'main_date', table: 'jobs', column: 'other.date' }, { kind: 'role', column: 'other.date', role: 'note' }])).toEqual(understand(table));
  });
});

describe('names written in two ways', () => {
  const rows: Rows = [['Date', 'Customer', 'Total'], ['2026-01-05', 'ACME Inc', 1], ['2026-01-06', 'ACME Inc', 2], ['2026-01-07', 'Acme inc.', 4], ['2026-01-08', 'Café Sol', 8], ['2026-01-09', 'Cafe  Sol', 16], ['2026-01-10', 'Acme Tools', 32]];
  const table = data({ Sales: rows });
  const customers = (from: Dataset): unknown[] => from.tables[0]?.columns[1]?.cells ?? [];

  it('are proposed, never joined alone', () => {
    expect(understand(table).doubts.map((doubt) => doubt.merge)).toEqual([
      { column: 'sales.customer', keep: 'ACME Inc', variants: ['Acme inc.'] },
      { column: 'sales.customer', keep: 'Café Sol', variants: ['Cafe  Sol'] },
    ]);
    expect(customers(applyMerges(table, []))).toEqual(customers(table));
  });

  it('are joined when accepted, with the rows that changed, and the original stays', () => {
    const merge = { column: 'sales.customer', keep: 'ACME Inc', variants: ['Acme inc.'] };
    const joined = applyMerges(table, [{ kind: 'merge', merge }]);
    expect(customers(joined).slice(0, 3)).toEqual(['ACME Inc', 'ACME Inc', 'ACME Inc']);
    expect(joined.issues.at(-1)).toMatchObject({ code: 'names_merged', rows: [4], found: ['Acme inc.'], became: 'ACME Inc' });
    expect(customers(table)[2]).toBe('Acme inc.');
    expect(understand(joined, [{ kind: 'merge', merge }]).doubts).toHaveLength(1);
  });

  it('keep the one written with more care when they are used the same', () => {
    const one = data({ Sales: [['Date', 'Status', 'Total'], ['2026-01-05', 'PAGADO', 1], ['2026-01-06', 'pagado', 2], ['2026-01-07', 'Pagado', 4]] });
    expect(understand(one).doubts[0]?.merge?.keep).toBe('Pagado');
  });

  it('are not proposed again after a no', () => {
    const merge = { column: 'sales.customer', keep: 'ACME Inc', variants: ['Acme inc.'] };
    expect(understand(table, [{ kind: 'keep_apart', merge }]).doubts.map((doubt) => doubt.merge?.keep)).toEqual(['Café Sol']);
  });
});

describe('how sheets meet', () => {
  const orders: Rows = [['Order', 'Date', 'Customer', 'Total'], ['P1', '2026-01-05', 'Ana', 1], ['P2', '2026-01-06', 'Luis', 2], ['P3', '2026-01-07', 'Ana', 4], ['P4', '2026-01-08', 'Zoe', 4], ['P5', '2026-01-08', null, 4]];

  it('counts the rows without a partner', () => {
    const meaning = understand(data({ Orders: orders, Customers: [['Name', 'City'], ['Ana', 'Lima'], ['Luis', 'Quito'], ['Eva', 'Loja']] }));
    expect(meaning.joins).toEqual([{ from: 'orders.customer', to: 'customers.name', unmatched: [5, 6] }]);
  });

  it('finds the customers in a sheet of contacts', () => {
    const meaning = understand(data({ Orders: orders, Contacts: [['Name', 'City'], ['Ana', 'Lima'], ['Luis', 'Quito']] }));
    expect(meaning.joins.map((join) => join.to)).toEqual(['contacts.name']);
  });

  it('refuses a join that would multiply rows, and says why', () => {
    const meaning = understand(data({ Orders: orders, Customers: [['Name', 'City'], ['Ana', 'Lima'], ['Ana', 'Cuenca'], ['Luis', 'Quito']] }));
    expect(meaning.joins).toEqual([]);
    expect(meaning.refusedJoins).toEqual([{ from: 'orders.customer', to: 'customers.name', repeated: 1 }]);
  });

  it('does not join an order number with an invoice number', () => {
    const meaning = understand(data({ Orders: [['Order #', 'Total'], ['1', 5], ['2', 6]], Invoices: [['Invoice #', 'Total'], ['1', 5], ['2', 6]] }));
    expect(meaning.joins).toEqual([]);
  });

  it('goes from the payment to the invoice, even if each invoice has one payment', () => {
    const meaning = understand(data({ Pagos: [['Factura', 'Fecha', 'Monto'], ['F-1', '2026-01-05', 5], ['F-2', '2026-01-06', 6]], Facturas: [['Factura #', 'Cliente', 'Monto'], ['F-1', 'Ana', 5], ['F-2', 'Luis', 6]] }));
    expect(meaning.joins.map((join) => [join.from, join.to])).toEqual([['pagos.factura', 'facturas.factura']]);
  });
});
