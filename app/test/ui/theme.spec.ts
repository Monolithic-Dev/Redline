import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('E-I07: Light and dark theme contrast and layout', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`axe contrast and horizontal fit pass in ${theme} mode`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/?scenario=waiting&theme=${theme}`);
      await expect(page.getByTestId('panel-root')).toBeVisible();

      const mode = await page.evaluate(() =>
        document.documentElement.getAttribute('data-color-mode')
      );
      expect(mode).toBe(theme);

      const overflowList = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflowList).toBe(false);

      const axeList = await new AxeBuilder({ page }).analyze();
      expect(axeList.violations).toEqual([]);

      await page.getByTestId('proposal-open').first().click();
      await expect(page.getByTestId('detail-root')).toBeVisible();

      const overflowDetail = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflowDetail).toBe(false);

      const axeDetail = await new AxeBuilder({ page }).analyze();
      expect(axeDetail.violations).toEqual([]);
    });
  }
});
