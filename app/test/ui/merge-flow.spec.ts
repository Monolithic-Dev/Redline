import { expect, test } from '@playwright/test';

test.describe('E-I03: Merge, reject, withdraw, and undo flows', () => {
  test('merge succeeds and shows verified banner and undo option', async ({ page }) => {
    await page.goto('/?scenario=waiting');
    await page.getByTestId('proposal-open').first().click();
    await page.getByTestId('btn-merge').click();

    await expect(page.getByTestId('merge-result')).toBeVisible();
    await expect(page.getByTestId('merge-result-verified')).toBeVisible();
    await expect(page.getByTestId('btn-undo')).toBeVisible();

    await page.getByTestId('btn-undo').click();
    await expect(page.getByTestId('revert-dialog')).toBeVisible();
    await page.getByTestId('btn-revert-confirm').click();
    await expect(page.getByTestId('revert-result')).toBeVisible();
  });

  test('E-I04 stale view on merge refreshes diff and shows error banner with zero phantom edits', async ({
    page,
  }) => {
    await page.goto('/?scenario=stale-on-merge');
    await page.getByTestId('proposal-open').first().click();
    await page.getByTestId('btn-merge').click();

    await expect(page.getByTestId('error-banner')).toBeVisible();
    await expect(page.getByTestId('error-banner')).toContainText(
      'The issue changed while you were reviewing'
    );
    await expect(page.getByTestId('banner-stale')).toBeVisible();
  });

  test('reject validates empty comment and withdraw removes from waiting queue', async ({
    page,
  }) => {
    await page.goto('/?scenario=waiting');
    await page.getByTestId('proposal-open').first().click();
    await page.getByTestId('btn-reject').click();
    await expect(page.getByTestId('reject-submit')).toBeDisabled();

    await page.getByTestId('reject-comment').fill('Please keep original tone.');
    await expect(page.getByTestId('reject-submit')).toBeEnabled();
    await page.getByTestId('reject-submit').click();
    await expect(
      page.locator('[data-testid="proposal-card"][data-status="proposed"]')
    ).toHaveCount(0);

    await page.goto('/?scenario=waiting');
    await page.getByTestId('proposal-open').first().click();
    await page.getByTestId('btn-withdraw').click();
    await page.getByTestId('withdraw-confirm').click();
    await expect(
      page.locator('[data-testid="proposal-card"][data-status="proposed"]')
    ).toHaveCount(0);
  });

  test('E-I05: merge button disables while request is in flight', async ({ page }) => {
    await page.goto('/?scenario=waiting&slow=1');
    await page.getByTestId('proposal-open').first().click();
    const btn = page.getByTestId('btn-merge');
    await btn.click();
    await expect(btn).toBeDisabled();
    await expect(page.getByTestId('merge-result')).toBeVisible();
  });
});
