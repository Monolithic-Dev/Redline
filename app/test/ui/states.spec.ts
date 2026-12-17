import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Panel visual states and banners', () => {
  test('renders waiting proposals list and opens detail view', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/?scenario=waiting');
    await expect(page.getByTestId('panel-root')).toBeVisible();
    await expect(page.getByTestId('proposal-card').first()).toBeVisible();

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);

    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('detail-root')).toBeVisible();
    await expect(page.getByTestId('detail-diff')).toBeVisible();
    await expect(page.getByTestId('detail-risk')).toBeVisible();
    await expect(page.getByTestId('detail-preserve')).toBeVisible();
    await expect(page.getByTestId('btn-merge')).toBeEnabled();

    expect(errors).toEqual([]);
  });

  test('E-I01 / E-I02: empty non-sample state and Limits disclosure toggle', async ({ page }) => {
    await page.goto('/?scenario=empty');
    await expect(page.getByTestId('panel-empty')).toBeVisible();
    await expect(page.getByTestId('panel-empty')).toContainText('No proposals yet.');
    await expect(page.getByTestId('btn-scenario-basic')).toHaveCount(0);

    await page.getByTestId('limits-link').click();
    await expect(page.getByTestId('limits-content')).toBeVisible();
    await expect(page.getByTestId('limits-content')).toContainText(/attachments/i);
  });

  test('empty sample issue exposes inline scenario buttons', async ({ page }) => {
    await page.goto('/?scenario=empty-sample');
    await expect(page.getByTestId('btn-scenario-basic')).toBeVisible();
    await expect(page.getByTestId('btn-scenario-rebase')).toBeVisible();
    await expect(page.getByTestId('btn-scenario-conflict')).toBeVisible();

    await page.goto('/?scenario=merged');
    await expect(page.getByTestId('sample-scenarios')).toBeVisible();
    await expect(page.getByTestId('btn-scenario-rebase')).toBeVisible();
    await expect(page.getByTestId('btn-scenario-conflict')).toBeVisible();
  });

  test('renders stale, failed, interleaved, and normalized banners without console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/?scenario=stale');
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('banner-stale')).toBeVisible();

    await page.goto('/?scenario=failed');
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('banner-failed')).toBeVisible();

    await page.goto('/?scenario=merged-interleaved');
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('merge-result')).toContainText('Another edit landed');

    await page.goto('/?scenario=merged-normalized');
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('merge-result')).toContainText('Jira formatted part');

    await page.goto('/?scenario=error-retry');
    await expect(page.getByTestId('error-banner')).toBeVisible();
    await page.getByTestId('btn-error-retry').click();
    await expect(page.getByTestId('proposal-card').first()).toBeVisible();

    await page.goto('/?scenario=error-rejected');
    await expect(page.getByTestId('error-banner')).toBeVisible();
    await expect(page.getByTestId('error-banner')).toContainText('Something went wrong');

    expect(errors).toEqual([]);
  });
});
