# Decisions

To change one, add a new entry that says what it replaces and why.

| # | Decision | Why | Accepted cost |
|---|---|---|---|
| 1 | The model writes a plan, never the answer | A model can invent a total, and nobody would notice | Only questions that fit the plan language are answered |
| 2 | Our own small engine, with rows attached to every value | A SQL engine gives totals without saying which rows made them, and weighs megabytes in a phone | We maintain it |
| 3 | A real SQL database is the referee in the tests | Two independent ways to the same number find mistakes that one does not | Slower tests |
| 4 | Everything runs in the browser | Nobody uploads their sales to try a demo | Limited by the memory of the device |
| 5 | The demo understands questions with rules | Free, private, and the same every time | It knows fewer ways of asking than a model |
| 6 | Doubts are asked, not solved | `03/04/2026` has two readings, and choosing one in silence changes the month | One more tap |
| 7 | Exact numbers and days live in their own package, `exact` | `contracts` must not calculate, and everything else needs to | One more package |
| 8 | A plan can also subtract two measures, and group by day of the week | "How much do I make on each product" and "how much do they still owe me" are the questions an owner asks first | A slightly larger language to test |
| 9 | Our own reader of CSV and XLSX, over `fflate` ([how](reading.md)) | Every repair must be told, and the libraries do not tell | We maintain it |
| 10 | The model answers only with plans, never with text for the person ([how](ai.md)) | It has no place to write a number, a promise or a link | Refusals and choices sound the same as those of the rules |
| 11 | The API is called with `fetch`, without its SDK | It is one request, and everything it sends can be read in one file | New features of the API do not arrive by themselves |
| 12 | The page uses Preact ([MIT](https://github.com/preactjs/preact/blob/main/LICENSE), about 5 kB compressed) and nothing else at run time | The sheet, the answer and the doubts change together, and doing that by hand is how screens get out of step | One dependency more |
| 13 | The first screen is worked out when the page is built, by the same code that the worker runs | The person sees a real answer before the worker exists | The build has to run the engine |
| 14 | The rows fly on one canvas over the page, and the bars are ordinary buttons | Hundreds of moving pieces are cheap to paint; a keyboard and a screen reader still find each bar | Two drawings of the same bar, that must agree |
| 15 | Two fonts, cut to the letters that English and Spanish use, served with the page | Asking another site for a font would tell it who visits | 45 kB, and their [license](../apps/web/public/fonts-license.txt) travels with them |
| 16 | The page is tested in a real browser with Playwright (Apache-2.0) and axe (MPL-2.0), only for development | Overflow, focus, contrast and requests to other sites are invisible to unit tests | Slower checks |
