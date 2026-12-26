import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

/** Everything that a test needs to know about the page, and what no page of ours may ever do. */
export class Desk {
  readonly outside: string[] = [];
  readonly complaints: string[] = [];
  readonly page: Page;
  constructor(page: Page) {
    this.page = page;
  }

  async watch(): Promise<void> {
    const home = 'http://localhost:4173/some/folder/';
    const look = (url: string): void => {
      if (!url.startsWith(home) && !url.startsWith('blob:') && !url.startsWith('data:')) this.outside.push(url);
    };
    // The context also hears the requests of the worker.
    this.page.context().on('request', (request) => look(request.url()));
    this.page.on('websocket', (socket) => look(socket.url()));
    this.page.on('pageerror', (error) => this.complaints.push(error.message));
    this.page.on('console', (message) => { if (message.type() !== 'log') this.complaints.push(message.text()); });
    await this.page.addInitScript(() => {
      // Nobody asks where a voice goes in a test: the browser of the tests cannot listen.
      Object.assign(window, { attacked: 0 });
    });
  }

  field = () => this.page.getByRole('textbox');
  said = () => this.page.locator('.answer .big').first();
  bars = () => this.page.locator('.answer .bar, .answer .list button');
  marked = () => this.page.locator('.line.marked');
  business = (name: string | RegExp) => this.page.getByRole('navigation').getByRole('button', { name });

  async open(address = ''): Promise<void> {
    await this.page.goto(address);
    await expect(this.said()).toBeVisible();
  }
  async ask(question: string): Promise<void> {
    await this.field().fill(question);
    await this.field().press('Enter');
  }
  /** The rows that fly have landed. */
  async landed(): Promise<void> {
    await expect(this.page.locator('.chart.waiting')).toHaveCount(0);
  }
  /** Names under the bars that touch the one before. */
  crowded = (): Promise<(string | null)[]> => this.page.evaluate(() => {
    const range = document.createRange();
    const places = [...document.querySelectorAll('.names')].map((names) => [...names.children].filter((name) => name.textContent?.trim()).map((name) => {
      range.selectNodeContents(name);
      const { left, right } = range.getBoundingClientRect();
      return { left, right, text: name.textContent };
    }));
    return places.flatMap((names) => names.filter(({ left }, i) => i > 0 && left - (names[i - 1]?.right ?? 0) < 3).map(({ text }) => text));
  });
  async everyWidth(): Promise<void> {
    await this.page.emulateMedia({ reducedMotion: 'reduce' });
    await this.open('#es');
    for (const question of ['qué producto vende más', 'ventas por mes', 'ventas por día en noviembre', 'ventas por categoría']) {
      await this.ask(question);
      await this.landed();
      for (const width of [360, 430, 560, 600, 660, 700, 820, 1024, 1100, 1140, 1180, 1240, 1440, 1920]) {
        await this.page.setViewportSize({ width, height: 900 });
        await this.page.waitForTimeout(50);
        expect(await this.crowded(), `${question} at ${width}`).toEqual([]);
        expect(await this.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${question} at ${width}`).toBe(0);
      }
    }
  }
  /** Nothing goes out of the window, and axe has nothing to say. */
  async sound(): Promise<void> {
    await this.landed();
    const wide = await this.page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      // What scrolls inside its own box is not out of the window.
      const boxed = (element: Element): boolean => element.closest('.sheet, .try, nav, .hidden, .air, .drop') !== null;
      return [document.documentElement.scrollWidth > width ? 'page' : '', ...[...document.querySelectorAll('.desk *')].filter((element) => !boxed(element) && element.getBoundingClientRect().right > width + 1).map((element) => element.outerHTML.slice(0, 90))].filter(Boolean);
    });
    expect(wide).toEqual([]);
    expect(await this.crowded()).toEqual([]);
    const { violations } = await new AxeBuilder({ page: this.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html.slice(0, 100)).join(' | ')}`)).toEqual([]);
  }
  async upload(name: string, bytes: Uint8Array): Promise<void> {
    await this.page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  }
}

/** Each test starts with a watched page, and fails if it called another site or complained. */
export const test = base.extend<{ desk: Desk }>({
  desk: async ({ page }, use) => {
    const desk = new Desk(page);
    await desk.watch();
    await use(desk);
    expect(desk.outside, 'the page called another site').toEqual([]);
    expect(desk.complaints).toEqual([]);
  },
});
export { expect };
