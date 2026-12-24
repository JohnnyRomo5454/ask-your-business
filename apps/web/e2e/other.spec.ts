import { expect, test } from './page.ts';

/** The rest of the tests run in Chromium. This one is enough to know that Safari and Firefox do the same things. */
test('a short visit, in any browser @anywhere', async ({ desk, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await desk.open('#es');
  await expect(desk.marked().first()).toBeVisible({ timeout: 15_000 });
  await desk.ask('ventas por mes');
  await expect(desk.bars()).toHaveCount(13);
  await desk.landed();
  await desk.bars().nth(3).click();
  await expect(page.locator('.marked-bar')).toContainText('filas de mar 2026');
  await desk.business('Remodelación').click();
  await expect(desk.said()).toHaveText(/es quien más te debe: \$19,500/);
  await desk.upload('mio.csv', new TextEncoder().encode('Fecha,Producto,Monto\n2026-06-01,Té,"$1,200.50"\n2026-06-02,Café,$7.25\n'));
  await expect(desk.said()).toHaveText(/Leí 2 filas/);
  await desk.ask('total de ventas');
  await expect(desk.said()).toHaveText(/\$1,207\.75/);
  await desk.sound();
});
