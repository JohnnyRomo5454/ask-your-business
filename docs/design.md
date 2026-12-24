# Design

## The one idea
**Every bar is made of your rows.** The sheet is on the screen; when somebody asks, its rows leave the sheet, travel and stack until they are the bars of the chart. Touching a bar sends them back to their place, marked. That movement explains the product without a word, and it is the only big animation.

## Rules
- One thing at a time. One question, one answer. No dashboard full of cards.
- Show it moving instead of explaining it with text.
- Nobody should need instructions: the first screen already plays an example, and one tap takes control.
- Few words, in plain language. No "dataset", "query", "insight" or "schema" on the screen.
- Phone and computer are both first class. Nothing important below the fold.
- Fast: something useful before two seconds on a normal phone.

## Color
Ink `#1B1430`, violet `#6B3DF5`, pale violet `#EFEAFF`, white, and grey-violet `#6F6890` for secondary text. Several series are shades of the violet. No yellow, orange, pink or green. A doubt or a mistake is shown with a shape and words, in ink.

## Type
Titles in Bricolage Grotesque (800, 80% width), text in Hanken Grotesk. Both have an open license and are served from the project. No capitals for labels, no small titles over the titles, no arrows added to buttons.

## Not allowed
Identical rounded cards in a grid, gradients as decoration, a big number with three small ones under it, emojis, chat bubbles as the whole interface, and any text with contrast under WCAG AA.

## Movement
- Only on what changed, and always possible to interrupt.
- With `prefers-reduced-motion`, the end state appears at once.
- **Nothing that can be clicked lives inside an element with a CSS transform animation or `transform: scale`**: Chrome loses the clicks inside 3D scenes. Use `zoom` or animate a copy.
