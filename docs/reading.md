# How a file is read

| Found in the file | What happens | Said? |
|---|---|---|
| Titles above, notes below, repeated headers, totals and subtotals | Left out, so that nothing is added up twice. A "total" is one only when the row is emptier than the rest or its number is the sum of the rows above | Yes |
| Two tables, one below the other | Two tables | Yes |
| Hidden rows, columns and sheets | Included | Yes |
| A name merged over several rows | Repeated on each one. A merged amount is not: it would count twice | Yes |
| `$1,234.50`, `1.234,50 €`, `(120)`, `5-`, `1'234.50`, `15%` | Exact numbers, with their currency | When the style had to be deduced |
| `1.234` with nothing around to explain it | The column waits for an answer | A question |
| `03/04/2026` | Read with the order that the same column proves; if it proves none, the column waits for an answer | Yes, or a question |
| Two currencies | Kept apart, one per row | Yes |
| `pending` in a column of amounts | Left without value, with the text still visible | Yes |
| `00123`, phones, postal codes, invoice numbers | Text. They are never added up | — |
| `=1+1`, HTML, orders for an AI | Text, exactly as written | — |

Excel stores numbers as floating points and only trusts 15 digits: `4.4999999999999996` is read as the `4.5` that Excel shows.

A file is refused, with its reason, when it is empty, damaged, protected with a password, an old `.xls`, not a spreadsheet, or over the limits: 40 MB, 400 MB inflated, 200,000 rows and 200 columns.

## Why our own XLSX reader
Of the libraries published on npm, SheetJS stopped publishing there and ExcelJS weighs about a megabyte and has no recent releases. The part that is needed (cells, formats, shared strings, merges) fits in one file, and every repair can be told. Only unzipping is borrowed: `fflate`, MIT, about 8 kB, without dependencies, inflating in small bites with a limit that a zip bomb cannot lie about.
