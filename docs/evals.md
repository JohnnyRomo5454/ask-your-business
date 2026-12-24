# How well the demo understands questions

The demo understands questions with rules, not with an AI model. This page says how well, and how it was measured. Every question has the exact plan it must give; a plan that is almost right counts as wrong.

| Set | Answerable, exact plan | Must ask or refuse, done right | Wrong and said with confidence |
|---|---|---|---|
| 307 questions written together with the rules (155 in English, 152 in Spanish) | 241 of 241 | 66 of 66 | 0 |
| 60 questions written afterwards by someone who had not seen the rules, first run | 33 of 48 (69 %) | 11 of 12 | 0 |
| 90 more in the last review, by someone else, first run | 34 of 72 (47 %) | 18 of 18 | **5** |
| 60 more after correcting those, by a third one asked to look for traps, first run | 12 of 42 (29 %) | 18 of 18 | **3** |

The first set was used to build the rules, so it only proves that nothing gets broken. The other three are the honest ones. Each was written by another AI session that knew the three businesses and had not opened the rules, was run once, and its result was written here before touching anything. In the last two there was no expected plan: every answer was compared by hand with the same number calculated from the rows by another program.

**So, with questions it has never seen, the demo answered well between 29 % and 69 % of the time, depending on how hard they were. When it did not understand it almost always said so, and in 8 of 210 it answered something else.** Those eight wrong ones had a pattern:

- "Who have we paid more, Crew A or Crew B?" was answered by customer, and "how many invoices got paid late" with the average of days.
- "How many did we sell, and how much money was it" answered only the first half.
- "Money that came in from Marlowe" gave what was invoiced to them.
- One had the right number with the wrong words: invoices due in December were called invoices of December.

All of them are corrected, with a test for each one. What protects the person from the next one is that the answer always says what it measured, of whom and between which dates, and shows its rows. A real model in the place of the rules ([how](ai.md)) should understand more ways of speaking; it has not been measured, because it needs a paid key.

What they miss most: percentages of the total, some days of the week, two questions in one, "who has not bought since…", and ways of speaking that are not in the list.

Running these sets today gives better numbers that no longer measure anything. The table keeps the first ones.

The questions are in [`packages/ask/test/evals`](../packages/ask/test/evals). They run with the tests.
