# Architecture

```
file ─▶ table ─▶ meaning ─▶ (question ─▶ ask ─▶ plan) ─▶ engine ─▶ answer ─▶ screen
                                                   validated      with its rows
```

| Package | What it does | What it never does |
|---|---|---|
| `exact` | Exact decimals and fractions, the only rounding, and calendar days without time zone | Know what a spreadsheet is |
| `contracts` | Zod schemas and types shared by all: `Dataset`, `Meaning`, `Plan`, `Result`, `Answer`, `Issue` | Calculate or decide |
| `table` | Bytes of a CSV or XLSX become typed tables, with a list of every repair and doubt | Drop or change a cell without an `Issue` |
| `meaning` | Says what each column is (date, amount, customer, product, status…) and how tables join | Decide on a doubt: it returns candidates |
| `engine` | Runs a `Plan` over tables. Every value carries the ids of its rows | Read a question |
| `ask` | Turns a question into a `Plan`, a question back, or "I cannot answer that" | See rows, or calculate |
| `answer` | Chooses the chart, writes the sentence and the weekly report, from a `Result` | Contain a number that is not in the `Result` |
| `samples` | Three invented businesses, always the same, made from a fixed seed | Use a real name, brand or address |
| `writer` | Cells become the bytes of a CSV or XLSX, for samples and tests | Read a file |
| `apps/server` | Keeps the key of a real model, with a budget. The demo does not use it ([how](ai.md)) | Receive a row, or write a question in its log |
| `apps/web` | The screen. Everything runs in the browser, with the heavy work in a worker | Send the file anywhere |

`exact` and `contracts` ← every package ← `apps/web`. Packages of the same level only meet through `contracts`. The linter enforces it (`tools/boundaries.js`), and a test breaks the rule on purpose.

## The plan

The only thing that crosses from language to numbers. A closed and versioned JSON:

- `measure`: sum, count, distinct count, average, minimum or maximum of a column, a difference of two measures, a ratio, or a share of the total
- `filters`: equals, one of, contains, between, empty, some days of the week, and time ranges
- `time`: absolute, or relative to a reference day that is always given
- `groupBy`: up to two columns, a period (day, week, month, quarter, year) or the day of the week
- `compare`: with the previous period, or the same one a year before
- `sort` and `limit`

A plan that names a column that does not exist, adds up text or mixes currencies is refused with a reason that a person understands.

## Numbers

Amounts are integers in the smallest unit found in the column, with their scale. Averages and ratios are exact fractions until they are shown. Rounding lives in one function.

## Where a number comes from

A `Result` has cells, and each cell the ids of its rows (`sheet` and original row number, as Excel shows it). The screen can always go from a bar to its rows, and back.

## The page

`apps/web` has three parts that know little of each other:

- `brain.ts` opens files, answers and finds rows. It has no screen. It runs in a worker, in the build and in the tests.
- `desk.ts` is everything that can happen on the page, without the page. What the person did last always wins, and the file on the screen is always the one that the worker has, whatever order the replies arrive in.
- The screen (`app.tsx`, `sheet.tsx`, `chart.tsx`, `flight.ts`) draws the desk and formats nothing.

The page carries a content policy with `connect-src 'none'`: the browser itself refuses to send anything. A test watches every request and fails on the first one that leaves the folder.
