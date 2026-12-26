import { expect, test } from './page.ts';

test.describe('in a hurry', () => {
  test('writing while the example plays replaces what it wrote', async ({ desk, page }) => {
    await page.goto('');
    await page.waitForTimeout(500);
    await desk.field().click();
    await page.keyboard.type('sales by hour');
    await page.keyboard.press('Enter');
    await expect(desk.field()).toHaveValue('sales by hour');
    await expect(desk.said()).toHaveText(/You sold/);
    // The next question is written over this one, without deleting anything.
    await page.keyboard.type('sales by month');
    await page.keyboard.press('Enter');
    await expect(desk.field()).toHaveValue('sales by month');
  });

  test('a double click asks once, and the back button of the browser goes to the question before', async ({ desk, page }) => {
    await desk.open();
    await desk.ask('sales by month');
    await expect(desk.bars()).toHaveCount(13);
    await desk.field().fill('best day of the week');
    await page.getByRole('button', { name: 'Ask', exact: true }).dblclick();
    await expect(desk.bars()).toHaveCount(7);
    await page.goBack();
    await expect(desk.field()).toHaveValue('sales by month');
    await expect(desk.bars()).toHaveCount(13);
    await page.goBack();
    await expect(desk.said()).toHaveText(/Avocado toast/);
  });

  test('asking while the rows fly, and changing business in the middle: the last thing wins', async ({ desk, page }) => {
    await desk.open();
    for (const question of ['sales by month', 'sales by hour', 'sales by category']) {
      await desk.ask(question);
      await page.waitForTimeout(150);
    }
    await expect(desk.said()).toHaveText(/Drinks|Kitchen|Bakery/);
    await desk.business('Online shop').click();
    await desk.business('Remodeling').click();
    await expect(desk.said()).toHaveText(/owes you the most/);
    await desk.landed();
    await expect(page.getByRole('tab', { name: /Invoices/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Returns/ })).toHaveCount(0);
  });
});

test.describe('without a mouse', () => {
  test('everything can be reached and used with the keyboard', async ({ desk, page }) => {
    await desk.open();
    const reach = async (name: RegExp, key = 'Tab'): Promise<void> => {
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press(key);
        const label = await page.evaluate(() => { const one = document.activeElement; return one?.getAttribute('aria-label') ?? one?.textContent ?? ''; });
        if (name.test(label)) return;
      }
      throw new Error(`Never reached ${name}`);
    };
    await reach(/^Ask about this sheet/);
    await page.keyboard.type('sales by month');
    await page.keyboard.press('Enter');
    await expect(desk.bars()).toHaveCount(13);
    await desk.landed();
    await reach(/^Feb 2026/);
    // The place of the keyboard is always seen.
    expect(await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle)).toBe('solid');
    await page.keyboard.press('Enter');
    await expect(desk.marked().first()).toBeVisible();
    await expect(page.locator('.marked-bar [role=status]')).toHaveText(/rows of Feb 2026/);

    await desk.ask('sales by day in november');
    await desk.landed();
    await reach(/November 1|Nov 1/);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.readout')).toHaveText(/Nov.* 3/);
    await page.keyboard.press('Enter');
    await expect(page.locator('.marked-bar [role=status]')).toHaveText(/rows? of Nov.* 3/);
  });

  test('a screen reader hears the answer, the bars with their values, and a table with its real row numbers', async ({ desk, page }) => {
    await desk.open();
    await expect(desk.marked().first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('status').first()).toHaveText(/Avocado toast sold the most: \$14,430\.50/);
    await expect(page.getByRole('button', { name: /^Avocado toast, \$14,430\.50, 986 rows, See its rows$/ })).toHaveAttribute('aria-pressed', 'true');
    const table = page.getByRole('table');
    await expect(table).toHaveAttribute('aria-rowcount', '5889');
    await expect(table.getByRole('row', { selected: true }).first().getByRole('rowheader')).toHaveText('6');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.getByRole('button', { name: 'Español' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page).toHaveTitle('Pregúntale a tu negocio');
  });

  test('with reduced motion nothing flies, and everything is there at once', async ({ desk, page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const drawn = CanvasRenderingContext2D.prototype;
      const real = drawn.fillRect;
      Object.assign(window, { flown: 0 });
      drawn.fillRect = function (...place) { (window as unknown as { flown: number }).flown++; real.apply(this, place); };
    });
    await desk.open();
    await expect(desk.field()).toHaveValue('Which product brings in the most money?');
    await desk.ask('sales by month');
    await expect(desk.bars()).toHaveCount(13);
    await desk.bars().nth(3).click();
    await expect(desk.marked().first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { flown: number }).flown)).toBe(0);
    await desk.sound();
  });
});

test('the names under the bars have their place at every width', async ({ desk }) => {
  await desk.everyWidth();
});

test.describe('where it lives', () => {
  test('the browser itself refuses to send anything out of the page', async ({ desk, page }) => {
    await desk.open();
    const tries = await page.evaluate(async () => {
      const refused = async (what: () => Promise<unknown>): Promise<boolean> => what().then(() => false, () => true);
      return [await refused(() => fetch('https://example.test/')), await refused(() => fetch(location.href))];
    });
    expect(tries).toEqual([true, true]);
    // The browser complains of the two tries, and of nothing else.
    expect(desk.complaints.filter((text) => !/connect-src|Fetch API/.test(text))).toEqual([]);
    desk.complaints.length = 0;
  });

  test('the language follows the browser and the address', async ({ desk, page, browser }) => {
    await desk.open('#es');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pregúntale a tu negocio');
    await page.evaluate(() => { location.hash = '#en'; });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ask Your Business');
    const other = await browser.newContext({ locale: 'es-EC' });
    const spanish = await other.newPage();
    await spanish.goto('');
    await expect(spanish.getByRole('heading', { level: 1 })).toHaveText('Pregúntale a tu negocio');
    await other.close();
  });

  for (const [address, home] of [['', 'https://johnnyromo5454.github.io/'], ['?work', 'https://johnnyromo5454.github.io/?work'], ['?work=1#es', 'https://johnnyromo5454.github.io/?work']] as const) {
    test(`the only link is the one of the header, "${address}"`, async ({ desk, page }) => {
      await desk.open(address);
      await expect(page.getByRole('link')).toHaveCount(1);
      await expect(page.getByRole('link')).toHaveAttribute('href', home);
      await expect(page.getByRole('link')).toHaveText(/^Demo (by|de) Johnny Romo$/);
      await page.getByRole('button', { name: /^(Español|English)$/ }).click();
      expect(new URL(page.url()).search).toBe(address.replace(/#.*/, ''));
      const everything = await page.content();
      expect(everything).not.toMatch(/github\.com|mailto:|tel:|whatsapp|linkedin|[\w.]+@[\w-]+\.[a-z]{2,}/i);
    });
  }
});
