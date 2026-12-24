# Ask Your Business

*[En español](README.es.md)*

Upload a spreadsheet, ask a question in plain words, and see the answer with the exact rows it came from.

**[Try the demo](https://johnnyromo5454.github.io/ask/#en)**

![A question at the top, the bars that answer it on the right, and on the left the spreadsheet with the 986 rows of the first bar marked](docs/images/demo-en.png)

Three invented businesses are ready to ask: a café, a remodeling company and an online shop. Or use your own Excel or CSV file: it never leaves your browser.

## What it does

- **Reads real spreadsheets.** Titles above the table, repeated headers, totals in the middle, dates written in several ways, prices as text. Everything it repairs or leaves out is told.
- **Asks when there is a doubt.** Is `03/04/2026` March or April? Are “Marlowe dental” and “Marlowe Dental LLC” the same client?
- **Answers in English and Spanish**, with one sentence, a chart, and the notes you need to trust it.
- **Shows where a number comes from.** Touch a bar, and its rows are marked in the sheet. You can download them.
- **Says what changed in your week**, only with facts: it never invents a cause.

## How each promise is tested

| Promise | How it is tested |
|---|---|
| The numbers are right | 2,500 random questions are also answered by a real Postgres database, and total, groups and rows must be the same. No difference is accepted |
| Every number knows its rows | Every value carries its row numbers. Adding those rows by hand must give the same number |
| Nothing is repaired in silence | 70 difficult files, each with the exact list of notices it must give |
| It does not answer another question | 307 questions with their exact answer. With 349 that it had never seen, 9 were answered wrong the first time; [the whole count is here](docs/evals.md) |
| No number is invented in a sentence | Every number of every sentence must be in the result of the calculation |
| Your file stays with you | A test fails if the page calls another site, and the page itself forbids it to the browser |
| It works for everybody | The whole tour in a real browser, in 4 sizes and 2 languages: keyboard, screen reader labels, less motion, and no accessibility error found by axe |
| A malicious file does no harm | Zip bombs, formulas, HTML and orders written in cells, names that break JavaScript, files that lie about their size |

It opens in under 2 seconds on a simulated slow phone network, with less than 120 kB.

## What it does not do

- **It is not a chatbot.** The demo understands questions with rules written for it. It knows many ways of asking, not all of them, and says so when it does not understand.
- **A real AI model is ready, and has never been run.** The piece that puts Claude in the place of the rules is written and tested with hand-made replies, without a real key. The model would only turn the question into a plan: it never sees your rows, and never calculates. [How it works](docs/ai.md).
- It does not give the percentage of each part at once, compare two groups of days, or answer two questions together.
- It does not predict, give advice or explain why.
- It does not save your file or your questions. When you close the page, they are gone.
- It has been tested in Chromium, with a short visit in Firefox and WebKit. Not on a real phone, and dictation has not been tried with a real voice.

## Run it

You need Node 22.18 or later.

```sh
npm ci
npm run dev      # the demo, in http://localhost:5173
npm run check    # types, rules of the code and tests
npm run evals    # how well it understands questions
npm run build    # the page to publish, in apps/web/dist
npm run e2e      # the tour in a real browser (first: npx playwright install chromium)
```

## Status

| Part | State |
|---|---|
| Shared contracts and exact numbers | Done |
| Reading Excel and CSV | Done |
| Understanding the columns | Done |
| Calculation, with the rows behind each number | Done |
| Questions in English and Spanish | Done |
| Charts and weekly report | Done |
| AI model, tested with hand-written replies | Done |
| Demo | Done |

For your own files: [from a client's spreadsheet to answers they trust](docs/client-guide.md).

How it is built: [architecture](docs/architecture.md), [decisions](docs/decisions.md), [reading files](docs/reading.md), [calculating](docs/calculation.md), [understanding questions](docs/evals.md), [writing answers](docs/answers.md), [a real model](docs/ai.md), [the three businesses](docs/samples.md) and [design](docs/design.md).

Every company, person and address is invented.

© 2026 Johnny Romo. All rights reserved.
