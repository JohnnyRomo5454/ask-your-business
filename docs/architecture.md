# Architecture

```
file ─▶ table ─▶ meaning ─▶ (question ─▶ ask ─▶ plan) ─▶ engine ─▶ answer ─▶ screen
                                                   validated      with its rows
```

| Package | What it does | What it never does |
|---|---|---|
| `contracts` | Zod schemas and types shared by all: `Dataset`, `Meaning`, `Plan`, `Result`, `Answer`, `Issue` | Contain logic |
| `table` | Bytes of a CSV or XLSX become typed tables, with a list of every repair and doubt | Drop or change a cell without an `Issue` |
| `meaning` | Says what each column is (date, amount, customer, product, status…) and how tables join | Decide on a doubt: it returns candidates |
| `engine` | Runs a `Plan` over tables. Every value carries the ids of its rows | Read a question |
| `ask` | Turns a question into a `Plan`, a question back, or "I cannot answer that" | See rows, or calculate |
| `answer` | Chooses the chart, writes the sentence and the weekly report, from a `Result` | Contain a number that is not in the `Result` |
| `apps/web` | The screen. Everything runs in the browser, with the heavy work in a worker | Send the file anywhere |

`contracts` ← every package ← `apps/web`. Packages of the same level only meet through `contracts`. The linter enforces it.

## The plan

The only thing that crosses from language to numbers. A closed and versioned JSON:

- `measure`: sum, count, distinct count, average, minimum or maximum of a column, or a ratio of two measures
- `filters`: equals, one of, contains, between, empty, and time ranges
- `time`: absolute, or relative to a reference day that is always given
- `groupBy`: up to two columns, or a period (day, week, month, quarter, year)
- `compare`: with the previous period, or the same one a year before
- `sort` and `limit`

A plan that names a column that does not exist, adds up text or mixes currencies is refused with a reason that a person understands.

## Numbers

Amounts are integers in the smallest unit found in the column, with their scale. Averages and ratios are exact fractions until they are shown. Rounding lives in one function.

## Where a number comes from

A `Result` has cells, and each cell the ids of its rows (`sheet` and original row number, as Excel shows it). The screen can always go from a bar to its rows, and back.
