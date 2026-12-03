// MS-02 S0 — /design-system gallery in a real browser (contract §D, T108 §2–§7).
// Runs for every {ar, en} × {light, dark}. Synthetic copy only; no external network.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolveColors } from '../../../packages/ui/tokens/lib.mjs';

const tokens = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/ui/tokens/tokens.json', import.meta.url)), 'utf8'));
const colors = resolveColors(tokens);

const hexToRgb = (hex: string): string => {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${n[0]}, ${n[1]}, ${n[2]})`;
};

type Lang = 'ar' | 'en';
type Theme = 'light' | 'dark';
const LANGS: readonly Lang[] = ['ar', 'en'];
const THEMES: readonly Theme[] = ['light', 'dark'];
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const url = (lang: Lang, theme: Theme | 'system', density: 'comfortable' | 'compact' = 'comfortable') =>
  `/design-system?lang=${lang}&theme=${theme}&density=${density}`;

/** Fails the test if the page requests anything outside localhost (lan isolation, zero CDN). */
function guardNetwork(page: Page): string[] {
  const external: string[] = [];
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && !['data:', 'blob:'].includes(u.protocol)) external.push(req.url());
  });
  return external;
}

async function open(page: Page, lang: Lang, theme: Theme | 'system', density: 'comfortable' | 'compact' = 'comfortable') {
  await page.goto(url(lang, theme, density));
  await expect(page.locator('main#main')).toBeVisible();
}

for (const lang of LANGS) {
  for (const theme of THEMES) {
    test.describe(`/design-system ${lang} ${theme}`, () => {
      let external: string[] = [];
      test.beforeEach(async ({ page }) => {
        external = guardNetwork(page);
        await open(page, lang, theme);
      });
      test.afterEach(() => {
        expect(external, 'external requests').toEqual([]);
      });

      test('html lang/dir/data-theme are set', async ({ page }) => {
        const html = page.locator('html');
        await expect(html).toHaveAttribute('lang', lang);
        await expect(html).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
        await expect(html).toHaveAttribute('data-theme', theme);
      });

      test('has every component section and the token swatches', async ({ page }) => {
        for (const id of ['cmp-01', 'cmp-02', 'cmp-03', 'cmp-04', 'cmp-05', 'cmp-07', 'cmp-12', 'cmp-13', 'cmp-14', 'cmp-15', 'cmp-16', 'cmp-17', 'cmp-19', 'tokens']) {
          const section = page.locator(`section#${id}`);
          await expect(section, id).toHaveCount(1);
          if (id !== 'tokens') await expect(section).toHaveAttribute('aria-labelledby', /.+/);
        }
      });

      test('zero axe violations (WCAG 2.2 AA tags, contrast included)', async ({ page }) => {
        const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      });

      test('body background is the canvas token for the theme', async ({ page }) => {
        const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        expect(bg).toBe(hexToRgb(colors['color.bg.canvas']?.[theme] ?? ''));
      });

      test('first Tab focuses the skip link', async ({ page }) => {
        await page.keyboard.press('Tab');
        const skip = page.locator('a[href="#main"]').first();
        await expect(skip).toBeFocused();
        await expect(skip).toBeVisible(); // visible on focus (WCAG 2.4.7)
      });

      test('ConfirmDialog traps focus and restores it to the trigger', async ({ page }) => {
        const trigger = page.locator('section#cmp-15 button').first();
        await trigger.click();
        const dialog = page.getByRole('alertdialog');
        await expect(dialog).toBeVisible();
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press(i % 2 === 0 ? 'Tab' : 'Shift+Tab');
          expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
        }
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
      });

      test(`Tabs: ${lang === 'ar' ? 'ArrowLeft' : 'ArrowRight'} moves to the next tab`, async ({ page }) => {
        const tabs = page.locator('section#cmp-07').getByRole('tab');
        await tabs.first().click();
        await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press(lang === 'ar' ? 'ArrowLeft' : 'ArrowRight');
        await expect(tabs.nth(1)).toBeFocused();
        await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
      });

      test('compact density makes the Button shorter, but ≥ 32px (WCAG 2.5.8 / T108 §2.4)', async ({ page }) => {
        const button = page.locator('section#cmp-01 button').first();
        const comfortable = (await button.boundingBox())?.height ?? 0;
        await open(page, lang, theme, 'compact');
        await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
        const compact = (await page.locator('section#cmp-01 button').first().boundingBox())?.height ?? 0;
        expect(comfortable).toBeGreaterThanOrEqual(44);
        expect(compact).toBeLessThan(comfortable);
        expect(compact).toBeGreaterThanOrEqual(32);
      });
    });

    test.describe(`/design-system ${lang} ${theme} reduced motion`, () => {
      test.use({ reducedMotion: 'reduce' });

      test('no transition or animation lasts longer than 120ms', async ({ page }) => {
        await open(page, lang, theme);
        const offenders = await page.evaluate(() => {
          const toMs = (list: string) =>
            Math.max(0, ...list.split(',').map((s) => s.trim()).map((s) => (s.endsWith('ms') ? parseFloat(s) : parseFloat(s) * 1000)).filter((n) => !Number.isNaN(n)));
          const bad: string[] = [];
          for (const el of [document.documentElement, ...document.querySelectorAll('*')]) {
            for (const pseudo of [null, '::before', '::after'] as const) {
              const cs = getComputedStyle(el, pseudo);
              const t = toMs(cs.transitionDuration);
              const a = toMs(cs.animationDuration);
              if (t > 120 || a > 120) bad.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${pseudo ?? ''} transition=${t} animation=${a}`);
            }
          }
          return bad;
        });
        expect(offenders).toEqual([]);
      });
    });
  }
}

test('system theme follows prefers-color-scheme: dark', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  try {
    await open(page, 'en', 'system');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe(hexToRgb(colors['color.bg.canvas']?.dark ?? ''));
  } finally {
    await context.close();
  }
});

// DualDatePicker must not overflow at 360px; day buttons flex in width but keep WCAG 2.5.8 sizes.
for (const lang of LANGS) {
  for (const density of ['comfortable', 'compact'] as const) {
    test.describe(`/design-system ${lang} ${density} at 360px`, () => {
      test.use({ viewport: { width: 360, height: 800 } });

      test('DualDatePicker grid fits, day buttons keep target sizes (Gregorian and Hijri)', async ({ page }) => {
        await open(page, lang, 'light', density);
        const section = page.locator('section#cmp-05');
        const minHeight = density === 'comfortable' ? 44 : 32;
        const check = async (which: string) => {
          const table = section.locator('table[role="grid"]:visible');
          await expect(table, which).toHaveCount(1);
          const fit = await table.evaluate((t) => ({ sw: t.scrollWidth, cw: t.clientWidth }));
          expect(fit.sw, `${which}: table scrollWidth ${fit.sw} vs clientWidth ${fit.cw}`).toBeLessThanOrEqual(fit.cw);
          const buttons = table.locator('button');
          const n = await buttons.count();
          expect(n, `${which}: day buttons`).toBeGreaterThan(0);
          for (let i = 0; i < n; i++) {
            const box = await buttons.nth(i).boundingBox();
            expect(box?.width ?? 0, `${which}: day ${i} width`).toBeGreaterThanOrEqual(24);
            expect(box?.height ?? 0, `${which}: day ${i} height`).toBeGreaterThanOrEqual(24);
            expect(box?.height ?? 0, `${which}: day ${i} height`).toBeGreaterThanOrEqual(minHeight);
          }
          const sec = await section.evaluate((s) => ({ sw: s.scrollWidth, cw: s.clientWidth }));
          expect(sec.sw, `${which}: section scrollWidth ${sec.sw} vs clientWidth ${sec.cw}`).toBeLessThanOrEqual(sec.cw);
        };
        await check('Gregorian');
        await section.getByRole('tab').nth(1).click();
        await check('Hijri');
      });
    });
  }
}
