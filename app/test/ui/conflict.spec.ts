import { expect, test } from '@playwright/test';

test.describe('Partial merge, blockers, and conflict resolution in undo', () => {
  test('renders conflict list and supports partial merge of non-conflicting ops', async ({
    page,
  }) => {
    await page.goto('/?scenario=conflict');
    await page.getByTestId('proposal-open').first().click();

    await expect(page.getByTestId('banner-conflict')).toBeVisible();
    await expect(page.getByTestId('conflict-list')).toBeVisible();
    await expect(page.getByTestId('btn-merge')).toBeDisabled();
    await expect(page.getByTestId('btn-merge-partial')).toHaveText('Merge 2 of 3 changes');

    await page.getByTestId('btn-merge-partial').click();
    await expect(page.getByTestId('merge-result')).toBeVisible();
  });

  test('disables merge when blocker is active and shows plain-language reason', async ({
    page,
  }) => {
    await page.goto('/?scenario=conflict-blocker');
    await page.getByTestId('proposal-open').first().click();

    await expect(page.getByTestId('banner-blockers')).toContainText('self-merge');
    await expect(page.getByTestId('btn-merge')).toBeDisabled();
    await expect(page.getByTestId('btn-merge-partial')).toHaveCount(0);
  });

  test('supports per-patch conflict choice during undo', async ({ page }) => {
    await page.goto('/?scenario=undo-conflict');
    await page.getByTestId('proposal-open').first().click();
    await page.getByTestId('btn-undo').click();

    await expect(page.getByTestId('revert-dialog')).toBeVisible();
    const select = page.getByTestId('revert-resolution-0');
    await expect(select).toBeVisible();
    await select.selectOption('keep-current');

    await page.getByTestId('btn-revert-confirm').click();
    await expect(page.getByTestId('revert-result')).toContainText('Partially undone');
  });
});
