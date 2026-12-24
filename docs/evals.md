# How well the demo understands questions

The demo understands questions with rules, not with an AI model. This page says how well, and how it was measured. Every question has the exact plan it must give; a plan that is almost right counts as wrong.

| Set | Answerable, exact plan | Must ask or refuse, done right | Wrong and said with confidence |
|---|---|---|---|
| 307 questions written together with the rules (155 in English, 152 in Spanish) | 241 of 241 | 66 of 66 | 0 |
| 60 questions written afterwards by someone who had not seen the rules, first run | 33 of 48 (69 %) | 11 of 12 | 0 |

The second line is the honest one. The first set was used to build the rules, so it only proves that nothing gets broken. The second was written by another AI session that knew the three businesses and the format of a plan, but had not opened the rules. It was run once and its result was written here before touching anything.

In the 60 new ones, the rules never gave a wrong answer: when they did not understand, they said so or asked. What they missed were ways of speaking: "takings", "how many lattes went out the door", "cuánta lana nos han pagado", "cuánto le metimos a materiales".

Some of those words were added later, so running the 60 today gives a better number that no longer measures anything. The table keeps the first one.

By language, first run: English 16 of 24 and 6 of 6; Spanish 17 of 24 and 5 of 6.

The questions are in [`packages/ask/test/evals`](../packages/ask/test/evals). They run with the tests.
