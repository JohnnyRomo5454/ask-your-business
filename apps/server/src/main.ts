import { setTimeout as wait } from 'node:timers/promises';
import { Budget } from './budget.ts';
import { createPlanServer } from './server.ts';
import { readSettings } from './settings.ts';

const settings = readSettings(process.env);
if ('missing' in settings) {
  console.error(settings.missing);
  process.exit(1);
}
const { key, model, origins, dollarsPerDay, port, file } = settings;
createPlanServer({
  claude: { key, model, timeoutMs: 15_000, fetch, wait: async (ms, signal) => void (await wait(ms, undefined, signal ? { signal } : {}).catch(() => undefined)) },
  budget: new Budget({ file, dollarsPerDay, today: () => new Date().toISOString().slice(0, 10) }),
  origins,
  perMinute: 20,
  now: Date.now,
  log: (line) => console.log(JSON.stringify(line)),
}).listen(port, () => console.log(`Listening on ${port} with ${model}, up to $${dollarsPerDay} a day.`));
