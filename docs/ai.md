# Turning on a real model

The demo does not use one: it understands questions with rules, in the browser. This is what is ready for the day a real model takes that place. **Nothing here has been run with a real key.** It is tested with replies written by hand from the documentation, in `apps/server/test/recorded`.

## What changes and what does not
Only the step from the question to the plan. The model never sees a row, never calculates and never writes a sentence for the person. It answers with a plan, two or three plans to choose from, or a refusal with its reason. Its plan goes through the same validation as any other; if it does not run, the model is asked once more with the reason, and then the rules answer.

## What is sent
One function decides it: `whatIsSent`, in [`packages/ask/src/model/outgoing.ts`](../packages/ask/src/model/outgoing.ts). Its result can be shown on the screen word for word.

- The question, the language and the reference day.
- The names of tables and columns, their type and what they were taken for.
- The previous plan, with "kept 1" in place of each name in it, and why the last one was refused.
- **Only with permission**, the different names of products, categories, statuses, channels, reasons, ways of paying and projects. Never names of customers, people or suppliers.

Rows are not sent, and there is no field to put them in. The server checks it again and refuses anything else. A test looks for every cell of the three businesses in what is sent.

If a person writes a name in the question, that name travels, because the question does.

## How to turn it on
1. Create a key in the [Claude Console](https://platform.claude.com) and put a spending limit there too.
2. On a server of yours, copy `.env.example` to `.env`, fill in the key and `AYB_ORIGINS` (the address of the page), and start it: `node --env-file=.env apps/server/src/main.ts`.
3. In the worker of the page, use `createModelPlanner({ send: sendTo('https://your-server/plan', { fetch }), shareValues, fallback: rulesPlanner, check })` in place of `rulesPlanner`, and allow that address in the page's Content Security Policy.
4. Measure it before trusting it: `ANTHROPIC_API_KEY=… npm run evals -- --planner claude --dollars 0.50`. Without a key, or without saying how much you accept to spend, it does nothing.

The key lives only in the server. The server has a limit of dollars per day that survives a restart, a limit of calls per minute, a time limit, and a log with times, codes and costs that has no field for a question or a name.

The budget and the pace are kept by one process. With several copies of the server, they need a shared place. Behind a proxy, every visitor has the address of the proxy and shares one pace.

## Checked in the documentation on 24 December 2026
| What | Where |
|---|---|
| `output_config.format` with `type: "json_schema"`; the answer comes as text | [Raw JSON schema](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/raw-json-schema) |
| `anyOf` and not `oneOf`, `additionalProperties: false`, no recursion, no `minimum` | [Schema rules](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules) |
| The JSON only follows the schema when `stop_reason` is `end_turn` | [Troubleshooting](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/troubleshooting) |
| `refusal`, `max_tokens`, `schema_enforcement_failed` | [Stop reasons](https://platform.claude.com/docs/en/api/handling-stop-reasons) |
| Errors 429, 500 and 529, `retry-after`, `x-should-retry`, and the version `2026-10-21` | [Errors](https://platform.claude.com/docs/en/api/errors) |
| `output_config.effort` | [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) |
| Prices, and the model for fast extraction | [Models](https://platform.claude.com/docs/en/models/overview), [Haiku 5.5](https://platform.claude.com/docs/en/models/haiku-5-5/overview) |

## Still to be checked with a key
- That the API compiles this schema: there are limits of size that the documentation does not give in numbers.
- That `effort` and `format` work together: each page shows only its own.
- How many of the evaluation questions the model gets right, how long it takes and what each one costs.
- Whether 4,096 tokens are enough when the model thinks before answering.
