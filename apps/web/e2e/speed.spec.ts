import { expect, test } from './page.ts';

/** A phone of the middle range on a slow 4G: the profile that Lighthouse calls "slow 4G", with the processor four times slower. */
test('on a phone with a slow network, the sheet and the title are there in under two seconds', async ({ desk, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let weight = 0;
  let counting = true;
  session.on('Network.loadingFinished', ({ encodedDataLength }) => { if (counting) weight += encodedDataLength; });
  await page.addInitScript(() => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector('.sheet [role=cell]:not(:empty)')) return;
      watch.disconnect();
      requestAnimationFrame(() => requestAnimationFrame((now) => Object.assign(window, { useful: now })));
    });
    watch.observe(document, { childList: true, subtree: true });
  });
  await page.goto('');
  await page.waitForFunction(() => 'useful' in window);
  counting = false;
  const useful = await page.evaluate(() => (window as unknown as { useful: number }).useful);
  await expect(desk.said()).toHaveText(/Avocado toast/);
  test.info().annotations.push({ type: 'useful', description: `${Math.round(useful)} ms` }, { type: 'weight', description: `${Math.round(weight / 1024)} kB` });
  if (process.env['AYB_SAY']) console.log(`useful in ${Math.round(useful)} ms, ${Math.round(weight / 1024)} kB before the worker`);
  expect(useful).toBeLessThan(2000);
  // Page, code, style and fonts. The worker comes later, when somebody is already looking at the sheet.
  expect(weight).toBeLessThan(120 * 1024);
});
