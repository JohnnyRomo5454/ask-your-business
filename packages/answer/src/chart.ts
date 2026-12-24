import type { Block, Chart, Group, Language, Mark, Plan, Unit } from '@ayb/contracts';
import { fraction, toPosition, type Fraction } from '@ayb/exact';
import { show } from './format.ts';
import { sayKey, type Lookup } from './words.ts';

/** More than this and nobody compares bars: they look for a name. */
const MOST_BARS = 12;
const MOST_PERIODS = 16;
const MOST_LISTED = 60;
const MOST_SERIES = 5;

/** Whether the groups have an order of their own, that is not from large to small. */
export function inOrder(plan: Plan, lookup: Lookup): boolean {
  const [group] = plan.groupBy;
  return group !== undefined && (group.by !== 'column' || lookup.role(group.column) === 'hour');
}

/**
 * The plan to draw. "The best month" is one bar, and one bar says nothing:
 * the others come with it, and the best one stands out.
 */
export function planToDraw(plan: Plan, lookup: Lookup): Plan {
  if (plan.groupBy.length !== 1) return plan;
  if (inOrder(plan, lookup)) return { ...plan, limit: null, sort: { by: 'group', direction: 'asc' } };
  return plan.limit === 1 ? { ...plan, limit: 8 } : plan;
}

const nothing = (value: Fraction | null | undefined): boolean => !value;

function kindOf(plan: Plan, block: Block, lookup: Lookup): Pick<Chart, 'kind' | 'why'> {
  const { groups, unit } = block;
  if (plan.groupBy.length === 0) return { kind: 'number', why: 'one_number' };
  if (unit.kind === 'date' || groups.length === 0 || groups.every((group) => nothing(group.now.value))) return { kind: 'list', why: 'dates_or_nothing_to_draw' };
  const period = plan.groupBy.findIndex((group) => group.by === 'period');
  if (plan.groupBy.length === 2) {
    const [first, second] = [0, 1].map((i) => new Set(groups.map((group) => JSON.stringify(group.keys[i]))).size) as [number, number];
    const series = period === 0 ? second : period === 1 ? first : Math.min(first, second);
    const steps = (first * second) / Math.max(1, series);
    if (series > MOST_SERIES || (period < 0 && steps > MOST_BARS)) return { kind: 'list', why: 'many_groups' };
    return period >= 0 ? { kind: 'line', why: 'over_time' } : { kind: 'bars', why: 'compare_groups' };
  }
  if (period >= 0) return groups.length > MOST_PERIODS ? { kind: 'line', why: 'over_time' } : { kind: 'bars', why: 'over_time' };
  return groups.length > MOST_BARS && !inOrder(plan, lookup) ? { kind: 'list', why: 'many_groups' } : { kind: 'bars', why: 'compare_groups' };
}

/** Round steps for the axis: 0, 500, 1000. */
export function ticksFor(low: number, high: number): number[] {
  const span = high - low;
  if (!(span > 0)) return [0];
  const rough = span / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((times) => times * power).find((one) => one >= rough) ?? power * 10;
  const ticks: number[] = [];
  for (let at = Math.ceil(low / step - 1e-9); at * step <= high + step * 1e-9; at++) ticks.push(at * step || 0);
  return ticks;
}

/** A drawing made of numbers, without a screen: positions from 0 to 1, that anybody can check or animate. */
export function chartOf(plan: Plan, block: Block, lookup: Lookup, language: Language, winners: ReadonlySet<Group>): Chart {
  const { kind, why } = kindOf(plan, block, lookup);
  const { unit } = block;
  const groups = kind === 'list' ? block.groups.slice(0, MOST_LISTED) : block.groups;
  const roles = plan.groupBy.map((group) => lookup.role(group.column));
  const amount = (value: Fraction | null | undefined): number => (value ? toPosition(value) : 0);
  const values = kind === 'number' ? [amount(block.total.value), amount(block.before?.value)] : groups.flatMap((group) => [amount(group.now.value), amount(group.before?.value)]);

  // Zero is always in the drawing: a bar that starts at 90 makes 100 look like the double of 95.
  const [least, most] = [Math.min(0, ...values), Math.max(0, ...values)];
  const ticks = ticksFor(least, most);
  const step = ticks.length > 1 ? (ticks[1] ?? 0) - (ticks[0] ?? 0) : 1;
  const low = least < 0 ? Math.min(least, (ticks[0] ?? 0) - (least < (ticks[0] ?? 0) ? step : 0)) : 0;
  // A percentage alone is a part of the whole bar, and not a full one.
  const whole = kind === 'number' && unit.kind === 'percent' && least === 0 && most <= 1;
  const high = whole ? 1 : most > 0 ? Math.max(most, ticks.at(-1) ?? 0) : 0;
  const size = high - low || 1;
  const at = (value: number): number => Math.min(1, Math.max(0, (value - low) / size));
  const zero = at(0);
  const bar = (value: Fraction | null | undefined): { start: number; size: number } => {
    const end = at(amount(value));
    return { start: Math.min(zero, end), size: Math.abs(end - zero) };
  };
  const text = (value: Fraction | null | undefined): string => show(value ?? null, unit, language);

  if (kind === 'number') {
    const mark: Mark = {
      group: 0, label: '', text: text(block.total.value), ...bar(block.total.value), negative: (block.total.value?.n ?? 0n) < 0n, at: 0.5, width: 1, missing: nothing(block.total.value), strong: true, incomplete: false,
      before: block.before ? { text: text(block.before.value), ...bar(block.before.value) } : null, series: 0, rows: block.total.rows,
    };
    return { kind, why, marks: [mark], ticks: [], zero, series: [] };
  }

  // With two groups, one goes along the drawing and the other one is a shade.
  const period = plan.groupBy.findIndex((group) => group.by === 'period');
  const counts = [0, 1].map((i) => new Set(groups.map((group) => JSON.stringify(group.keys[i]))).size);
  const shade = plan.groupBy.length < 2 ? -1 : period === 0 ? 1 : period === 1 ? 0 : (counts[0] ?? 0) < (counts[1] ?? 0) ? 0 : 1;
  const along = shade === 0 ? 1 : 0;
  const places = [...new Set(groups.map((group) => JSON.stringify(group.keys[along])))];
  const shades = shade < 0 ? [] : [...new Set(groups.map((group) => JSON.stringify(group.keys[shade])))];
  const slot = 1 / Math.max(1, kind === 'list' ? groups.length : places.length);
  const marks = groups.map((group, index): Mark => {
    const place = kind === 'list' ? index : places.indexOf(JSON.stringify(group.keys[along]));
    const series = shade < 0 ? 0 : shades.indexOf(JSON.stringify(group.keys[shade]));
    const inside = kind === 'bars' && shades.length > 1 ? shades.length : 1;
    const width = (slot * 0.78) / inside;
    const label = kind === 'list' ? group.keys.map((key, i) => sayKey(key, roles[i] ?? 'label', language)).join(' · ') : sayKey(group.keys[along] ?? { kind: 'empty' }, roles[along] ?? 'label', language, 'short');
    return {
      group: index, label, text: text(group.now.value), ...bar(group.now.value), negative: (group.now.value?.n ?? 0n) < 0n,
      at: slot * (place + 0.5) + (inside > 1 ? width * (series - (inside - 1) / 2) : 0), width,
      missing: nothing(group.now.value), strong: winners.size === 0 || winners.has(group), incomplete: group.incomplete,
      before: group.before ? { text: text(group.before.value), ...bar(group.before.value) } : null, series, rows: group.now.rows,
    };
  });
  const names = shade < 0 ? [] : shades.map((key) => sayKey(groups.find((group) => JSON.stringify(group.keys[shade]) === key)?.keys[shade] ?? { kind: 'empty' }, roles[shade] ?? 'label', language));
  return { kind, why, marks, ticks: kind === 'list' ? [] : ticks.map((tick) => ({ at: at(tick), text: tickText(tick, step, unit, language) })), zero, series: names };
}

/** Ticks are round by construction, so writing them never hides a decimal. */
function tickText(tick: number, step: number, unit: Unit, language: Language): string {
  const decimals = Math.max(0, Math.min(9, -Math.floor(Math.log10(step) + 1e-9) + 1));
  const value = fraction(BigInt(Math.round(tick * 10 ** decimals)), 10n ** BigInt(decimals));
  return show(value, unit, language, { short: true });
}
