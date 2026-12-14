import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('S6 Home page scenarios (E-J02, E-J03)', () => {
  test('renders home sections and creates a sample issue', async ({ page }) => {
    await page.goto('/?scenario=home');
    await expect(page.getByTestId('home-root')).toBeVisible();
    await expect(page.getByTestId('home-queue')).toBeVisible();
    await expect(page.getByTestId('home-connect')).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);

    await page.getByTestId('btn-create-sample').click();
    await expect(page.getByTestId('sample-result')).toBeVisible();
    await expect(page.getByTestId('sample-result')).toContainText('SW-');
    await expect(page.getByTestId('sample-row').first()).toBeVisible();
  });

  test('E-J02: handles empty project list cleanly without crash', async ({ page }) => {
    await page.goto('/?scenario=home-empty');
    await expect(page.getByTestId('home-root')).toBeVisible();
    await expect(page.getByTestId('home-root')).toContainText(
      'No project where you can create issues was found.'
    );
    await expect(page.getByTestId('btn-create-sample')).toHaveCount(0);
  });

  test('E-J03: displays clear permission error when Create Issue is denied', async ({
    page,
  }) => {
    await page.goto('/?scenario=home-no-create');
    await page.getByTestId('btn-create-sample').click();

    await expect(page.getByTestId('error-banner')).toBeVisible();
    await expect(page.getByTestId('error-banner')).toContainText(
      'You do not have permission to do this.'
    );
  });
});
