import { defineConfig, type Plugin } from 'vite';

/** Works out the first screen when the page is built, with the same code that the worker uses. */
function firstView(): Plugin {
  return {
    name: 'first-view',
    resolveId: (id) => (id === 'virtual:first' ? '\0virtual:first' : null),
    async load(id) {
      if (id !== '\0virtual:first') return null;
      const { makeFirst } = (await import(new URL('./src/first.ts', import.meta.url).href)) as typeof import('./src/first.ts');
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(makeFirst()))});`;
    },
  };
}

export default defineConfig({
  // Any folder: the page never assumes where it lives.
  base: './',
  plugins: [firstView()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
