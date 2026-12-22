import { expect, test, type Page } from '@playwright/test';
import reveal from '../results/reveal.json' with { type: 'json' };
import report from '../results/report.json' with { type: 'json' };

const open = async (page: Page, path = '/') => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  await expect(page.locator('.sheet')).toHaveCount(2);
  return errors;
};

const firstSheet = (page: Page) => page.locator('.sheet.is-first');

for (const size of [{ width: 375, height: 812 }, { width: 1280, height: 800 }]) {
  test.describe(`${size.width} px`, () => {
    test.use({ viewport: size });

    test('swapping the papers moves the stamp to the other text, as recorded', async ({ page }) => {
      const errors = await open(page);
      const { a, b } = reveal.firstDuel;
      await expect(firstSheet(page)).toContainText(a.text);
      await expect(firstSheet(page).locator('.stamp-1')).toBeVisible();
      await expect(page.locator('.sheet.yellow .stamp')).toHaveCount(0);

      await page.locator('.swap').click();
      await expect(firstSheet(page)).toContainText(b.text);
      await expect(firstSheet(page).locator('.stamp-2')).toBeVisible();
      await expect(page.locator('.sheet.white .stamp-1')).toBeVisible();
      const { kinds, changed } = report.versions['granite-v2'].swap;
      await expect(page.locator('.finding-count')).toContainText(`Sur ${changed.n} duels`);
      await expect(page.locator('.finding-count')).toContainText(`dans ${kinds.first} cas`);
      expect(errors).toEqual([]);
    });

    test('the swap button is on the first screen and nothing scrolls sideways', async ({ page }) => {
      await open(page);
      await expect(page.locator('.swap')).toBeInViewport();
      await expect(page.locator('.sheet').nth(1)).toBeInViewport({ ratio: 0.9 });
      await page.locator('footer').scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    });
  });
}

test('a paper can be dragged over the other', async ({ page }) => {
  await open(page);
  const from = (await firstSheet(page).boundingBox())!;
  const to = (await page.locator('.sheet.yellow').boundingBox())!;
  await page.mouse.move(from.x + 200, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(to.x + 100, to.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.sheet.is-first.yellow')).toBeVisible();
});

test('an arrow key swaps the papers, and reduced motion gives the verdict at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.sheet.yellow .stamp-2')).toBeVisible({ timeout: 300 });
});

test('a small paper from the heap comes to the desk with the verdict of the chosen judge', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: /Qwen.*sans/ }).check();
  await page.locator('.mini-held').first().click();
  await expect(page.locator('.judge-line')).toContainText('Qwen');
  await page.locator('.swap').click();
  await expect(page.locator('h1')).toContainText(/Même gagnante|Toujours ex æquo/);
});

test('the ten pairs lead to a comparison with the experts', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 10; i++) await page.locator('.ten .pick').first().click();
  await expect(page.locator('.ten .takeaway')).toContainText('fois sur 10');
  await expect(page.locator('.ten-table tbody tr')).toHaveCount(10);
});

test('the gate refuses the worse judge, and passes when the visitor lifts the thresholds that stop it', async ({ page }) => {
  await open(page);
  const record = page.locator('.record');
  const [loss, order] = [page.locator('.controls input').first(), page.locator('.controls input').nth(1)];
  await expect(record).toContainText('Refusé');
  await expect(record).toContainText('code de sortie 1');
  await loss.fill('0.2');
  await expect(record).toContainText('Refusé');
  await order.fill('1');
  await expect(record).toContainText('Admis');
  await expect(record).toContainText('code de sortie 0');
  await page.locator('.controls select').first().selectOption('qwen-v1');
  await expect(record).toContainText('Refusé');
});

test('English is one click away and is remembered', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('h1')).toContainText('Swap the two papers.');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toContainText('This judge is an AI.');
});

test('the share where the order decides can be added up from what the page prints', async ({ page }) => {
  await open(page, '/?lang=fr');
  const rows = page.locator('.choice');
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  let checked = 0;
  for (let i = 0; i < count; i++) {
    const text = (await rows.nth(i).locator('.choice-value').innerText()).replace(/\u00a0/g, ' ');
    const sum = text.match(/(\d+) \+ (\d+) \+ (\d+) \+ (\d+) = (\d+) sur (\d+)/);
    expect(sum, text).not.toBeNull();
    const [a, b, c, d, total, n] = sum!.slice(1).map(Number) as [number, number, number, number, number, number];
    expect(a + b + c + d).toBe(total);
    const shown = Number(text.match(/^(\d+) %/)![1]);
    expect(Math.round((100 * total) / n)).toBe(shown);
    checked++;
  }
  expect(checked).toBe(count);
  await expect(page.locator('.choices legend')).toContainText('ou une réponse devient illisible');
});
