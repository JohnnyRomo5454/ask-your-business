import type { Doubt, FileProblem, Issue, Language, PlanProblem, Role } from '@ayb/contracts';
import { parseIso } from '@ayb/exact';
import { sayDay } from './format.ts';
import { both, type Both, type Lookup } from './words.ts';

/** "rows 4, 7 and 12", or how many when they are too many to read. After "en", Spanish needs the article. */
export function sayRows(rows: readonly number[], language: Language, article = false): string {
  const en = language === 'en';
  if (article && !en && rows.length <= 4) return `${rows.length === 1 ? 'la' : 'las'} ${sayRows(rows, language)}`;
  if (rows.length === 1) return `${en ? 'row' : 'fila'} ${rows[0]}`;
  if (rows.length <= 4) return `${en ? 'rows' : 'filas'} ${rows.slice(0, -1).join(', ')} ${en ? 'and' : 'y'} ${rows.at(-1)}`;
  return `${rows.length} ${en ? 'rows' : 'filas'}`;
}

/** What was found in the file and what was done, in one sentence. */
export function sayIssue(issue: Issue, columnName: string | null, language: Language): string {
  const rows = sayRows(issue.rows, language);
  const the = sayRows(issue.rows, language, true);
  const one = issue.rows.length === 1;
  const column = columnName ? both(`“${columnName}”: `, `«${columnName}»: `) : both('', '');
  const first = issue.found[0] ?? '';
  const quoted = both(issue.found.slice(0, 2).map((one) => `“${one}”`).join(', '), issue.found.slice(0, 2).map((one) => `«${one}»`).join(', '));
  const became = issue.became ?? '';
  const order = (en: boolean): string => (became === 'dmy' ? (en ? 'day first' : 'primero el día') : en ? 'month first' : 'primero el mes');
  const texts: Record<Issue['code'], () => Both> = {
    text_above_skipped: () => both(`The titles above the table (${rows}) are not data.`, `Los títulos de arriba (${rows}) no son datos.`),
    note_skipped: () => both(`A note in ${rows} is not data.`, `Una nota en ${the} no es un dato.`),
    total_skipped: () => both(`${one ? 'A total' : 'Totals'} in ${rows} left out, so that nothing counts twice.`, `${one ? 'Un total' : 'Los totales'} en ${the} ${one ? 'quedó' : 'quedaron'} fuera, para no contar dos veces.`),
    repeated_header_skipped: () => both(`The header is repeated in ${rows}. Left out.`, `El encabezado se repite en ${the}. Quedó fuera.`),
    sheet_empty: () => both(`The sheet “${issue.sheet}” is empty.`, `La hoja «${issue.sheet}» está vacía.`),
    several_tables_in_sheet: () => both(`The sheet “${issue.sheet}” has several tables, one below the other.`, `La hoja «${issue.sheet}» tiene varias tablas, una debajo de otra.`),
    header_missing: () => (became ? both(`A column without a name is called “${became}”.`, `Una columna sin nombre se llama «${became}».`) : both('The table has no header, so the columns are called A, B, C.', 'La tabla no tiene encabezado, así que las columnas se llaman A, B, C.')),
    header_repeated: () => both(`Two columns are called “${first}”. The second one is “${became}”.`, `Dos columnas se llaman «${first}». La segunda es «${became}».`),
    header_cleaned: () => both(`Extra spaces removed from the name “${became}”.`, `Se quitaron espacios de más del nombre «${became}».`),
    hidden_rows_included: () => both(`Hidden ${rows}: they count too.`, `Ocultas, ${rows}: también cuentan.`),
    hidden_columns_included: () => both(`Hidden columns (${issue.found.join(', ')}) are included.`, `Las columnas ocultas (${issue.found.join(', ')}) están incluidas.`),
    hidden_sheet_included: () => both(`The hidden sheet “${issue.sheet}” is included.`, `La hoja oculta «${issue.sheet}» está incluida.`),
    merged_cells: () => (issue.action === 'changed' ? both(`Merged cells: the name was repeated in ${rows}.`, `Celdas combinadas: el nombre se repitió en ${the}.`) : both(`Merged amounts count only once (${rows}).`, `Los montos combinados cuentan una sola vez (${rows}).`)),
    encoding_assumed: () => both('An old way of saving letters. The accents were repaired.', 'Las letras venían en un formato antiguo. Se repararon los acentos.'),
    spaces_removed: () => both(`${column.en}extra spaces removed in ${rows}.`, `${column.es}se quitaron espacios de más en ${the}.`),
    value_not_read: () => both(`${column.en}${quoted.en} in ${rows} is not a value. It does not count.`, `${column.es}${quoted.es} en ${the} no es un valor. No cuenta.`),
    error_cell: () => both(`${column.en}an Excel error (${first}) in ${rows}. It does not count.`, `${column.es}un error de Excel (${first}) en ${the}. No cuenta.`),
    formula_without_value: () => both(`${column.en}a formula without its result in ${rows}. Open the file in Excel and save it again.`, `${column.es}una fórmula sin resultado en ${the}. Abre el archivo en Excel y guárdalo otra vez.`),
    number_style_used: () => both(`${column.en}“${first}” is read with ${became === 'comma' ? 'comma' : 'point'} decimals.`, `${column.es}«${first}» se lee con ${became === 'comma' ? 'coma' : 'punto'} decimal.`),
    number_style_unclear: () => both(`${column.en}what is “${first}”?`, `${column.es}¿cuánto es «${first}»?`),
    dash_is_zero: () => both(`${column.en}“${first}” is zero (${rows}).`, `${column.es}«${first}» es cero (${rows}).`),
    two_digit_year: () => both(`${column.en}short years, such as “${first}”, are completed.`, `${column.es}los años cortos, como «${first}», se completaron.`),
    currencies_mixed: () => both(`${column.en}there are several currencies (${became}). They are not added up together.`, `${column.es}hay varias monedas (${became}). No se suman entre sí.`),
    currency_partly_missing: () => both(`${column.en}no currency in ${rows}. Read as ${became}, like the rest.`, `${column.es}sin moneda en ${the}. Se lee como ${became}, igual que el resto.`),
    currency_from_column: () => both(`The currency (${became}) comes from the column “${first}”.`, `La moneda (${became}) sale de la columna «${first}».`),
    date_order_used: () => both(`${column.en}dates such as “${first}” are read ${order(true)}, because the same column proves it.`, `${column.es}fechas como «${first}» se leen ${order(false)}, porque la misma columna lo demuestra.`),
    date_order_unclear: () => both(`${column.en}which day is “${first}”?`, `${column.es}¿qué día es «${first}»?`),
    dates_maybe_swapped: () => both(`${column.en}Excel may have swapped day and month in ${rows}. Check them.`, `${column.es}puede que Excel haya cambiado el día por el mes en ${the}. Revísalas.`),
    date_not_possible: () => both(`${column.en}${quoted.en} does not exist in the calendar (${rows}). It does not count.`, `${column.es}${quoted.es} no existe en el calendario (${rows}). No cuenta.`),
    time_of_day_kept: () => both(`${column.en}it also has the time. The day is used, and the time is kept.`, `${column.es}también trae la hora. Se usa el día, y la hora se guarda.`),
    duplicate_rows: () => both(`Repeated: ${rows}, equal to another one. They count, because they may be real.`, `Repetido: ${rows}, igual a otra. Cuentan, porque pueden ser reales.`),
    names_merged: () => both(`${column.en}${quoted.en} is now “${became}” (${rows}).`, `${column.es}${quoted.es} ahora es «${became}» (${rows}).`),
  };
  return texts[issue.code]()[language];
}

/** The two or three readings of a doubt of the file, ready to touch. */
export function sayOptions(issue: Issue, language: Language): { id: string; label: string }[] {
  return issue.options.map(({ id, example }) => {
    const day = parseIso(example);
    return { id, label: day === null ? example.replace(/\B(?=(\d{3})+(?!\d)(?!.*\.\d))/g, ',') : sayDay(day, language) };
  });
}

export function sayDoubt(doubt: Doubt, lookup: Lookup, language: Language): { question: string; options: { id: string; label: string }[] } {
  const en = language === 'en';
  if (doubt.merge) {
    const variants = doubt.merge.variants.map((name) => (en ? `“${name}”` : `«${name}»`)).join(', ');
    return {
      question: en ? `Is ${variants} the same as “${doubt.merge.keep}”?` : `¿${variants} es lo mismo que «${doubt.merge.keep}»?`,
      options: [{ id: 'yes', label: en ? 'Yes, the same' : 'Sí, lo mismo' }, { id: 'no', label: en ? 'No, different' : 'No, distintos' }],
    };
  }
  const table = lookup.table(doubt.table)?.name ?? '';
  const question = doubt.kind === 'main_date' ? (en ? `Which date matters in “${table}”?` : `¿Qué fecha importa en «${table}»?`) : en ? `Which amount matters in “${table}”?` : `¿Qué monto importa en «${table}»?`;
  return { question, options: doubt.columns.map((ref) => ({ id: ref, label: lookup.name(ref) })) };
}

/** What happened with a file that cannot be used, and what to do. */
export function sayFileProblem(problem: FileProblem, language: Language): string {
  const texts: Record<FileProblem, Both> = {
    empty: both('This file is empty.', 'Este archivo está vacío.'),
    no_rows: both('This file has titles but no rows below them.', 'Este archivo tiene títulos pero ninguna fila debajo.'),
    too_big: both('This file is over 40 MB. Try with a part of it.', 'Este archivo pasa de 40 MB. Prueba con una parte.'),
    inflates_too_much: both('This file grows too much when it opens. Save it again from Excel, or try with a part of it.', 'Este archivo crece demasiado al abrirse. Guárdalo otra vez desde Excel o prueba con una parte.'),
    too_many_rows: both('This file has over 200,000 rows. Try with one year.', 'Este archivo pasa de 200.000 filas. Prueba con un año.'),
    too_many_columns: both('This file has over 200 columns. Leave only the ones you need.', 'Este archivo pasa de 200 columnas. Deja solo las que necesitas.'),
    damaged: both('This file is damaged. Open it in Excel, save it again and try once more.', 'Este archivo está dañado. Ábrelo en Excel, guárdalo otra vez e inténtalo de nuevo.'),
    password: both('This file has a password. Save a copy without it and try again.', 'Este archivo tiene contraseña. Guarda una copia sin ella e inténtalo de nuevo.'),
    old_excel: both('This is an old Excel file (.xls). Open it and save it as .xlsx or CSV.', 'Es un archivo antiguo de Excel (.xls). Ábrelo y guárdalo como .xlsx o CSV.'),
    not_a_spreadsheet: both('This is not a spreadsheet. Choose an Excel (.xlsx) or CSV file.', 'Esto no es una hoja de cálculo. Elige un archivo de Excel (.xlsx) o CSV.'),
  };
  return texts[problem][language];
}

/** A plan that did not run, without a technical word. */
export function sayPlanProblem(problem: PlanProblem, lookup: Lookup, language: Language): string {
  const name = lookup.name(problem.about);
  const texts: Record<PlanProblem['code'], Both> = {
    not_a_plan: both('I could not turn that into a calculation. Try asking in another way.', 'No pude convertir eso en una cuenta. Prueba a preguntarlo de otra forma.'),
    unknown_table: both('That is not in your file.', 'Eso no está en tu archivo.'),
    unknown_column: both('Your file has no column for that.', 'Tu archivo no tiene una columna para eso.'),
    not_a_number: both(`“${name}” is not a number that can be added up.`, `«${name}» no es un número que se pueda sumar.`),
    not_a_date: both(`“${name}” has no dates.`, `«${name}» no tiene fechas.`),
    period_needs_date: both(`“${name}” has no dates.`, `«${name}» no tiene fechas.`),
    wrong_value: both(`I do not know how to look for “${problem.about}”.`, `No sé cómo buscar «${problem.about}».`),
    not_joined: both(`Your file does not say how this connects with “${name}”.`, `Tu archivo no dice cómo se une esto con «${name}».`),
    currencies_in_ratio: both('There are several currencies, and that would mix them.', 'Hay varias monedas, y eso las mezclaría.'),
    units_do_not_match: both('Those two things are not measured in the same way.', 'Esas dos cosas no se miden igual.'),
    uneven_periods: both('Those periods do not line up. Try by month or by day.', 'Esos periodos no coinciden. Prueba por mes o por día.'),
    too_many_groups: both('That gives too many pieces to show. Try by month, or with a filter.', 'Eso da demasiados pedazos para mostrar. Prueba por mes, o con un filtro.'),
  };
  return texts[problem.code][language];
}

const ROLE_LABELS: Record<Role, Both> = {
  date: both('date', 'fecha'), due_date: both('due date', 'vencimiento'), paid_date: both('payment date', 'fecha de pago'), hour: both('hour', 'hora'),
  amount: both('amount', 'monto'), cost: both('cost', 'costo'), unit_price: both('price', 'precio'), paid_amount: both('amount paid', 'monto pagado'), quantity: both('quantity', 'cantidad'), percent: both('percentage', 'porcentaje'), days_late: both('days late', 'días de atraso'), number: both('number', 'número'),
  customer: both('customer', 'cliente'), product: both('product', 'producto'), category: both('category', 'categoría'), status: both('status', 'estado'), person: both('person', 'persona'), project: both('project', 'obra'), supplier: both('supplier', 'proveedor'), place: both('place', 'lugar'), channel: both('channel', 'canal'), reason: both('reason', 'motivo'), payment_method: both('way of paying', 'forma de pago'),
  id: both('number that names it', 'número que lo nombra'), contact: both('contact', 'contacto'), label: both('text', 'texto'), note: both('note', 'nota'), flag: both('yes or no', 'sí o no'),
};
/** What a column was taken for. */
export const sayRole = (role: Role, language: Language): string => ROLE_LABELS[role][language];
