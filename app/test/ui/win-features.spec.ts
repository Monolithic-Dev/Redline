import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Feature A: Naive text round-trip comparison card', () => {
  test('panel shows naiveLoss card with lost counts when above zero and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=waiting');
    await page.getByTestId('proposal-open').first().click();

    const card = page.getByTestId('naive-loss-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('our own naive text round trip');
    await expect(card).toContainText('1 table');
    await expect(card).toContainText('1 mention');
    await expect(card).toContainText('1 image');

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('the panel hides the card when naiveLoss is zero', async ({ page }) => {
    await page.goto('/?scenario=plain-edit');
    await page.getByTestId('proposal-open').first().click();

    await expect(page.getByTestId('detail-root')).toBeVisible();
    await expect(page.getByTestId('naive-loss-card')).toHaveCount(0);
  });
});
