// Which package may import which. The linter reads this table, and
// tools/boundaries.test.ts breaks the rule on purpose to prove that it fails.

/** @type {Record<string, string[]>} */
export const ALLOWED = {
  exact: [],
  contracts: [],
  writer: [],
  table: ['exact', 'contracts'],
  meaning: ['exact', 'contracts'],
  samples: ['exact', 'contracts'],
  engine: ['exact', 'contracts'],
  ask: ['exact', 'contracts'],
  answer: ['exact', 'contracts'],
};

const NO_OUTSIDE = [
  'window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage',
  'indexedDB', 'HTMLElement', 'requestAnimationFrame', 'alert', 'fetch', 'XMLHttpRequest',
  'WebSocket', 'EventSource', 'Worker', 'self', 'process', 'Buffer', 'Date', 'performance',
  'setTimeout', 'setInterval', 'crypto', 'eval', 'Function', 'globalThis',
];

/** One lint block per package. */
export function boundaryRules() {
  return Object.entries(ALLOWED).map(([name, allowed]) => ({
    files: [`packages/${name}/src/**/*.ts`],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            regex: `^@ayb/(?!(${allowed.join('|') || '-'})$)`,
            message: `packages/${name} may only import: ${allowed.join(', ') || 'nothing of ours'}.`,
          },
          { regex: '^(\\.\\./){2,}', message: 'Leave a package only through its public entry.' },
          { regex: '^(node:|fs$|http|https$|net$|path$)', message: 'Packages do not touch the system or the network.' },
        ],
      }],
      'no-restricted-globals': ['error', ...NO_OUTSIDE.map((global) => ({
        name: global,
        message: 'Packages use no DOM, network, clock or timers: pass it as an argument.',
      }))],
      'no-restricted-properties': ['error', {
        object: 'Math', property: 'random', message: 'Randomness is injected with a seed.',
      }],
    },
  }));
}
