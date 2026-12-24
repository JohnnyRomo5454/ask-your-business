import { PRICES, type Model } from './claude.ts';

export interface Settings {
  readonly key: string;
  readonly model: Model;
  readonly origins: readonly string[];
  readonly dollarsPerDay: number;
  readonly port: number;
  readonly file: string;
}

/** Reads the settings, or says in plain words what is missing. The key only comes from the environment. */
export function readSettings(env: Readonly<Record<string, string | undefined>>): Settings | { readonly missing: string } {
  const key = env['ANTHROPIC_API_KEY']?.trim();
  if (!key) return { missing: 'ANTHROPIC_API_KEY is not set. Without a key there is no model, and the demo works without one.' };
  const model = env['AYB_MODEL'] ?? 'claude-haiku-5-5';
  if (!Object.hasOwn(PRICES, model)) return { missing: `AYB_MODEL must be one of: ${Object.keys(PRICES).join(', ')}. The price of the model is needed to respect the budget.` };
  const dollarsPerDay = Number(env['AYB_DOLLARS_PER_DAY'] ?? '1');
  if (!(dollarsPerDay > 0 && dollarsPerDay <= 100)) return { missing: 'AYB_DOLLARS_PER_DAY must be a number between 0 and 100.' };
  const origins = (env['AYB_ORIGINS'] ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
  if (origins.length === 0 || origins.some((origin) => !/^https?:\/\/[^/*]+$/.test(origin))) return { missing: 'AYB_ORIGINS must have the address of the site, such as https://example.com, without a slash at the end.' };
  const port = Number(env['PORT'] ?? '8787');
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { missing: 'PORT must be a number between 1 and 65535.' };
  return { key, model: model as Model, origins, dollarsPerDay, port, file: env['AYB_SPEND_FILE'] ?? '.data/spend.json' };
}
