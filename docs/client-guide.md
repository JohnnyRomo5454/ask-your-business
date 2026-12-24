# From a client's spreadsheet to answers they trust

**English** · [Español](client-guide.es.md)

The calculations are the same for everybody. What changes from one business to another is its files, its words and, if they want to ask freely, a real AI model.

## 1. What to ask

| Ask | It decides |
|---|---|
| One or two files exactly as you use them, with the names of people changed | If they are read well, before anything else |
| The 10 questions you ask yourself most | The first tests, and if the rules are enough |
| The right answer to those 10, from where you get it today | How to know that it works |
| What do you call things: jobs or projects, members or customers? | The words to add |
| Will you ask those questions, or anything? | [A real model](ai.md), or not |
| Who will see it, and may the files leave the computer? | A page alone, or a server |

## 2. From what they ask to where it goes

| The client asks for | It is | Where |
|---|---|---|
| Their name, their colors | Two files | `apps/web/src/text.ts`, `apps/web/src/style.css` |
| A column that was not recognized | One word in a list | `packages/meaning/src/words.ts` |
| Another way to say something | One word in a list | `packages/ask/src/lexicon.ts` |
| A calculation that does not exist | A new measure, in the engine and in its referee | `packages/contracts/src/plan.ts`, `packages/engine` |
| To ask anything, in their own words | A real model in the place of the rules, with their key and their limit | [Turning on a real model](ai.md) |
| To read from a system instead of a file | Something that gives the same `Dataset` | `packages/contracts/src/dataset.ts` |
| To save files, or accounts for a team | Not included: it needs a server with a database | A project of its own |

## 3. The order that works

1. **Open their files** in the page. Write down what was read wrong and which doubts it raises. No file leaves the computer.
2. **Ask the 10 questions** and compare with the answers they trust. A different number is investigated before going on: sometimes the one that was wrong is the old one.
3. **Write those questions as tests**, in `packages/ask/test/evals`. From then on, every change shows if it made something worse.
4. **Decide about the model** with that result in hand. If it goes on, measure it first: `npm run evals -- --planner claude --dollars 1`.
5. **Publish** the folder `apps/web/dist`. It works in any static hosting and in any folder.
6. **Leave in writing** what it answers, what it does not, and who to tell when a number does not match.

## 4. Before saying that it is ready

- The 10 questions give the right number, and touching each bar shows the right rows.
- Their real file opens on a phone.
- They know that a question that is not understood gets a "no", and never a guess.
- `npm run check` and `npm run e2e` pass.
