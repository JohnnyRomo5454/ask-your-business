import { expect, test } from './page.ts';

const own = process.env['AYB_CHROMIUM'];
/** Who sees less asks the browser for bigger letters: here, a quarter bigger. */
test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=20'], ...(own ? { executablePath: own } : {}) } });

test('with bigger letters, the names under the bars still have their place', async ({ desk, page }) => {
  await desk.everyWidth();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');
});
