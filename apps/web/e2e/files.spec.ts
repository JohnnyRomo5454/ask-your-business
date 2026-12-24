import { readFile } from 'node:fs/promises';
import { writeCsv, writeXlsx } from '@ayb/writer';
import { expect, test } from './page.ts';

const text = (rows: string[][]): Uint8Array => writeCsv(rows);
const attack = '<img src=x onerror="window.attacked=1"><script>window.attacked=1</script>';

test('HTML in the cells is text everywhere: sheet, bars, answer, doubts, rows and report', async ({ desk, page }) => {
  await desk.open();
  await desk.upload('<b>mine</b>.csv', text([
    ['Date', `Product ${attack}`, 'Amount', 'Customer'],
    ...Array.from({ length: 40 }, (_, i) => [`2026-06-${String((i % 28) + 1).padStart(2, '0')}`, i % 3 ? attack : 'Tea', `$${i + 1}.00`, i % 2 ? '=HYPERLINK("https://bad.test","x")' : 'javascript:alert(1)']),
  ]));
  await expect(desk.said()).toHaveText(/I read 40 rows/);
  await expect(page.locator('.sheet').getByText(attack, { exact: true }).first()).toBeVisible();
  await desk.ask('sales by product');
  await expect(desk.said()).toContainText('<img src=x');
  await desk.landed();
  await desk.bars().first().click();
  await expect(page.locator('.marked-bar')).toContainText('<img src=x');
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download rows' }).click();
  const csv = await readFile(await (await saving).path(), 'utf8');
  // A spreadsheet that opens it must not run the formula.
  expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
  await page.getByRole('button', { name: 'Your week' }).click();
  const report = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download to print' }).click();
  expect(await readFile(await (await report).path(), 'utf8')).not.toMatch(/<img|<script/i);
  expect(await page.evaluate(() => (window as unknown as { attacked: number }).attacked)).toBe(0);
  expect(await page.locator('.desk img, .desk script, .desk a').count()).toBe(1);
});

test('a damaged file, an empty one and one that is not a sheet are told in words, and the desk goes on', async ({ desk, page }) => {
  await desk.open();
  const good = writeXlsx([{ name: 'S', rows: [['Date', 'Amount'], ['2026-01-01', '5']] }]);
  for (const [name, bytes] of [['cut.xlsx', good.slice(0, good.length / 2)], ['empty.csv', new Uint8Array()], ['photo.csv', new Uint8Array(4000).map((_, i) => (i * 73) % 256)], ['old.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])]] as const) {
    await desk.upload(name, bytes);
    await expect(page.getByRole('alert'), name).toBeVisible();
    await expect(page.getByRole('alert')).not.toHaveText(/undefined|null|Error|NaN|\[object/);
    await desk.ask('sales by month');
    await expect(desk.said(), name).toHaveText(/You sold \$48,015\.50/);
    await page.goBack();
  }
});

test('a huge file does not freeze the page: one over the limit is refused, one of 100,000 rows is answered', async ({ desk, page }) => {
  test.setTimeout(120_000);
  await desk.open();
  // Playwright sends up to 50 MB in memory.
  await desk.upload('huge.csv', new Uint8Array(44 * 1024 * 1024).fill(65));
  await expect(page.getByRole('alert')).toHaveText(/MB/, { timeout: 30_000 });

  await page.evaluate(() => {
    const seen = { last: performance.now(), worst: 0 };
    Object.assign(window, { seen });
    const beat = (): void => { const now = performance.now(); seen.worst = Math.max(seen.worst, now - seen.last); seen.last = now; setTimeout(beat, 10); };
    beat();
  });
  const rows = Array.from({ length: 100_000 }, (_, i) => [`2026-0${(i % 9) + 1}-1${i % 10}`, `Product ${i % 12}`, `$${(i % 500) + 1}.25`]);
  await desk.upload('big.csv', text([['Date', 'Product', 'Amount'], ...rows]));
  // From here on: handing 3 MB to the browser is the work of the test, not of the page.
  await page.evaluate(() => { (window as unknown as { seen: { worst: number } }).seen.worst = 0; });
  await expect(desk.said()).toHaveText(/100,000 rows/, { timeout: 60_000 });
  await desk.ask('sales by product');
  await expect(desk.bars().first()).toBeVisible();
  await desk.landed();
  // The thinking is in the worker, so the page always answers to the hand.
  expect(await page.evaluate(() => (window as unknown as { seen: { worst: number } }).seen.worst)).toBeLessThan(700);
  const places = page.locator('.sheet-rows');
  await places.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(page.getByRole('rowheader', { name: '100001' })).toBeVisible();
  expect(await page.locator('.sheet .line').count()).toBeLessThan(90);
});

test('a file dropped on the page opens', async ({ desk, page }) => {
  await desk.open();
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['Date,Amount\n2026-06-01,5\n2026-06-02,7\n'], 'mine.csv'));
    return transfer;
  });
  await page.dispatchEvent('.desk', 'dragenter', { dataTransfer: data });
  await expect(page.getByText('Drop it here')).toBeVisible();
  await page.dispatchEvent('.desk', 'drop', { dataTransfer: data });
  await expect(desk.said()).toHaveText(/I read 2 rows/);
  await expect(page.getByText('It stays on this device. Nothing is sent.')).toBeVisible();
});
