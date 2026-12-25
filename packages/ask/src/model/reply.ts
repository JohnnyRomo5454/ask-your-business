import { CannotReason, Plan } from '@ayb/contracts';
import { z } from 'zod';

/**
 * What the model may answer. There is no text for the person in it: the sentences are ours,
 * so the model has no place to write a number, a promise or a link.
 */
export const ModelReply = z.strictObject({
  kind: z.enum(['plan', 'clarify', 'cannot']),
  /** One for a plan, two or three for a doubt, none for a refusal. */
  plans: z.array(z.unknown()).max(3),
  reason: CannotReason.nullable(),
  /** The word of the question that was not understood. It only counts if it really is in the question. */
  about: z.string().max(60).nullable(),
});
export type ModelReply = z.infer<typeof ModelReply>;

type Schema = Readonly<Record<string, unknown>>;
const object = (properties: Record<string, Schema>): Schema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const oneOf = (...anyOf: Schema[]): Schema => ({ anyOf });
const NULL: Schema = { type: 'null' };
const TEXT: Schema = { type: 'string' };
const BOOLEAN: Schema = { type: 'boolean' };
const WHOLE: Schema = { type: 'integer' };
const choice = (...values: string[]): Schema => ({ type: 'string', enum: values });
const only = (value: string | number): Schema => ({ const: value });

const simple = (op: string): Schema => object({ op: only(op), column: TEXT });
const PERIOD = choice('day', 'week', 'month', 'quarter', 'year');

/**
 * The same plan as `contracts`, in the JSON Schema that the API accepts: `anyOf` and not `oneOf`, every property
 * required, nothing recursive, no minimums. What this cannot say (at most two groups, a real column) is checked after.
 */
export const REPLY_SCHEMA: Schema = {
  ...object({
    kind: choice('plan', 'clarify', 'cannot'),
    plans: { type: 'array', items: { $ref: '#/$defs/plan' } },
    reason: oneOf(choice(...CannotReason.options), NULL),
    about: oneOf(TEXT, NULL),
  }),
  $defs: {
    simple: oneOf(object({ op: only('count'), table: TEXT }), ...['sum', 'average', 'min', 'max', 'count_distinct'].map(simple)),
    difference: object({ op: only('difference'), left: { $ref: '#/$defs/simple' }, right: { $ref: '#/$defs/simple' } }),
    ratio: object({ op: only('ratio'), top: oneOf({ $ref: '#/$defs/simple' }, { $ref: '#/$defs/difference' }), bottom: { $ref: '#/$defs/simple' } }),
    share: object({ op: only('share'), of: oneOf(object({ op: only('count'), table: TEXT }), simple('sum')) }),
    filter: oneOf(
      object({ op: only('equals'), column: TEXT, value: oneOf(TEXT, BOOLEAN), not: BOOLEAN }),
      object({ op: only('one_of'), column: TEXT, values: { type: 'array', items: oneOf(TEXT, BOOLEAN) }, not: BOOLEAN }),
      object({ op: only('contains'), column: TEXT, text: TEXT, not: BOOLEAN }),
      object({ op: only('between'), column: TEXT, min: oneOf(TEXT, NULL), max: oneOf(TEXT, NULL), not: BOOLEAN }),
      object({ op: only('empty'), column: TEXT, not: BOOLEAN }),
      object({ op: only('weekday'), column: TEXT, days: { type: 'array', items: WHOLE }, not: BOOLEAN }),
    ),
    time: object({
      column: TEXT,
      range: oneOf(object({ kind: only('absolute'), from: TEXT, to: TEXT }), object({ kind: only('relative'), unit: PERIOD, from: WHOLE, to: WHOLE })),
    }),
    group: oneOf(object({ by: only('column'), column: TEXT }), object({ by: only('period'), column: TEXT, period: PERIOD }), object({ by: only('weekday'), column: TEXT })),
    plan: object({
      version: only(1),
      measure: oneOf({ $ref: '#/$defs/simple' }, { $ref: '#/$defs/difference' }, { $ref: '#/$defs/ratio' }, { $ref: '#/$defs/share' }),
      filters: { type: 'array', items: { $ref: '#/$defs/filter' } },
      time: oneOf({ $ref: '#/$defs/time' }, NULL),
      groupBy: { type: 'array', items: { $ref: '#/$defs/group' } },
      compare: oneOf(choice('previous_period', 'year_before'), NULL),
      sort: oneOf(object({ by: choice('value', 'group', 'change'), direction: choice('asc', 'desc') }), NULL),
      limit: oneOf(WHOLE, NULL),
      shown: oneOf(only('share'), NULL),
    }),
  },
};

/** The plans of a reply that have the right shape. */
export function plansOf(reply: ModelReply): Plan[] {
  return reply.plans.flatMap((plan) => {
    const parsed = Plan.safeParse(plan);
    return parsed.success ? [parsed.data] : [];
  });
}
