import { makeSample } from '@ayb/samples';
import { writeXlsx } from '@ayb/writer';
import { expect, test } from './page.ts';

const SIZES = [[390, 844], [820, 1180], [1366, 768], [1920, 1080]] as const;
const WORDS = {
  en: { builder: 'Remodeling', shop: 'Online shop', own: 'Your file', best: /Avocado toast sold the most: \$14,430\.50/, months: 'sales by month', monthsSaid: /You sold \$48,015\.50/, days: 'sales by day in november', next: 'and in october?', nextSaid: /October 2026/, open: 'how much did I make', choice: 'What I sold', cannot: 'who will win the world cup', owes: /owes you the most: \$19,500/, week: 'What changed this week', only: 'Only these', leave: 'Leave it as it is', read: /I read [\d,]+ rows/, versus: 'how much did I sell this week vs last week' },
  es: { builder: 'Remodelación', shop: 'Tienda', own: 'Tu archivo', best: /Tostada de aguacate es lo que más vendió: \$14,430\.50/, months: 'ventas por mes', monthsSaid: /Vendiste \$48,015\.50/, days: 'ventas por día en noviembre', next: '¿y en octubre?', nextSaid: /octubre de 2026/, open: 'cuánto gané', choice: 'Lo que vendí', cannot: 'quién ganará el mundial', owes: /es quien más te debe: \$19,500/, week: 'Qué cambió esta semana', only: 'Solo estas', leave: 'Dejarlo como está', read: /Leí [\d,]+ filas/, versus: 'cuánto vendí esta semana comparado con la pasada' },
} as const;

for (const [width, height] of SIZES) for (const language of ['en', 'es'] as const) {
  test(`the whole tour at ${width}, ${language}`, async ({ desk, page }, info) => {
    test.setTimeout(120_000);
    const words = WORDS[language];
    let shots = 0;
    const look = async (): Promise<void> => {
      await desk.sound();
      await page.screenshot({ path: info.outputPath(`${width}-${language}-${String(++shots).padStart(2, '0')}.png`) });
    };
    await page.setViewportSize({ width, height });
    await desk.open(`#${language}`);

    // The example plays alone and ends with the rows of a bar marked in the sheet.
    await expect(desk.said()).toHaveText(words.best);
    await expect(desk.marked().first()).toBeVisible({ timeout: 10_000 });
    await look();

    await desk.ask(words.months);
    await expect(desk.said()).toHaveText(words.monthsSaid);
    await desk.landed();
    await expect(desk.bars()).toHaveCount(13);
    await desk.bars().nth(2).click();
    await expect(desk.marked().first()).toBeVisible();
    await page.getByRole('button', { name: words.only }).click();
    await look();

    await desk.ask(words.days);
    await look();
    await desk.ask(words.next);
    await expect(desk.said()).toHaveText(words.nextSaid);
    await desk.ask(words.versus);
    await expect(desk.said()).toHaveText(/\$813\.75/);
    await look();

    await desk.ask(words.open);
    await look();
    await page.getByRole('button', { name: words.choice }).click();
    await expect(desk.said()).toHaveText(words.monthsSaid);
    await desk.ask(words.cannot);
    await expect(page.locator('.answer .options button').first()).toBeVisible();
    await look();

    await page.getByRole('button', { name: words.week }).click();
    await expect(page.locator('.report li').first()).toBeVisible();
    await look();
    await page.locator('.report li button').first().click();
    await expect(page.locator('.chart')).toBeVisible();
    await look();

    await desk.business(words.builder).click();
    await expect(desk.said()).toHaveText(words.owes);
    await expect(desk.business(words.builder)).toHaveAttribute('aria-pressed', 'true');
    await look();
    await desk.business(words.shop).click();
    await expect(desk.said()).toHaveText(/25\.9%/);
    await expect(page.locator('.sheet .line [role=cell]').first()).not.toBeEmpty();
    await look();

    await desk.business(words.own).click();
    await look();
    const messy = makeSample('builder', language, true);
    await desk.upload(messy.fileName, writeXlsx(messy.sheets));
    await expect(page.locator('.count')).toBeVisible();
    await look();
    await page.locator('.options button').first().click();
    const leave = page.getByRole('button', { name: words.leave });
    await expect(async () => {
      if (await leave.isVisible()) await leave.click({ timeout: 500 });
      await expect(desk.said()).toHaveText(words.read, { timeout: 300 });
    }).toPass();
    await page.locator('summary').click();
    await look();
  });
}
