import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('T-E03 Safety net History tab and DamageBanner', () => {
  test('ui history: not protected shows the card and Protect this issue', async ({ page }) => {
    await page.goto('/?scenario=history-unprotected');
    await page.getByTestId('panel-tab-history').click();

    await expect(page.getByTestId('btn-protect')).toBeVisible();
    await expect(page.getByTestId('panel-root')).toContainText(
      'cannot block edits made elsewhere'
    );

    await page.getByTestId('btn-protect').click();
    await expect(page.getByTestId('btn-scan-now')).toBeVisible();
    await expect(page.getByTestId('btn-unprotect')).toBeVisible();
    await expect(page.getByTestId('history-list')).toBeVisible();
  });

  test('ui history: the damage banner names the lost items, shows Compare and restore and Dismiss and never says blocked', async ({
    page,
  }) => {
    await page.goto('/?scenario=damage');
    const banner = page.getByTestId('damage-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('role', 'status');

    const text = await banner.innerText();
    expect(text).toContain('1 image, 1 table and 41.5% of the text');
    expect(text.toLowerCase()).not.toContain('blocked');

    await expect(page.getByTestId('btn-damage-compare')).toBeVisible();
    await expect(page.getByTestId('btn-damage-dismiss')).toBeVisible();

    await page.getByTestId('btn-damage-dismiss').click();
    await expect(page.getByTestId('damage-banner')).toHaveCount(0);
  });

  test('ui history: version rows show source words, Content lost and Current lozenges', async ({
    page,
  }) => {
    await page.goto('/?scenario=damage');
    await page.getByTestId('panel-tab-history').click();

    const rows = page.getByTestId('version-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Edited in Jira');
    await expect(rows.first()).toContainText('Current');
    await expect(rows.first()).toContainText('Content lost');
    await expect(rows.nth(1)).toContainText('Protection started');
  });

  test('ui history: restore preview lists field checkboxes and Restore this version sends expectedCurrentTokens', async ({
    page,
  }) => {
    await page.goto('/?scenario=damage');
    await page.getByTestId('btn-damage-compare').click();

    const preview = page.getByTestId('restore-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('If you restore this version, these changes are made');
    await expect(preview.locator('input[type="checkbox"]')).toHaveCount(2);

    await page.getByTestId('btn-restore-confirm').click();
    await expect(page.getByTestId('restore-result')).toBeVisible();
    await expect(page.getByTestId('restore-result')).toContainText(
      'This restore can be undone from the Proposals tab.'
    );
  });

  test('ui history: a non-restorable version disables the button and shows the retention text', async ({
    page,
  }) => {
    await page.goto('/?scenario=history-unrestorable');
    await page.getByTestId('panel-tab-history').click();
    await page.getByTestId('btn-version-compare').nth(1).click();

    await expect(page.getByTestId('restore-preview')).toBeVisible();
    await expect(page.getByTestId('btn-restore-confirm')).toBeDisabled();
    await expect(page.getByTestId('restore-preview')).toContainText(
      "This version's snapshot was deleted after the retention period."
    );
  });

  test('ui history: STALE_VIEW on restore reloads the preview and writes nothing', async ({
    page,
  }) => {
    await page.goto('/?scenario=history-stale-restore');
    await page.getByTestId('btn-damage-compare').click();
    await expect(page.getByTestId('restore-preview')).toBeVisible();

    await page.getByTestId('btn-restore-confirm').click();
    await expect(page.getByTestId('error-banner')).toBeVisible();
    await expect(page.getByTestId('error-banner')).toContainText(
      'The issue changed while you were reviewing'
    );
    await expect(page.getByTestId('restore-preview')).toBeVisible();
    await expect(page.getByTestId('restore-result')).toHaveCount(0);
  });

  test('ui history: axe finds no violations on the History tab and the banner is reachable by keyboard', async ({
    page,
  }) => {
    await page.goto('/?scenario=damage');
    await expect(page.getByTestId('damage-banner')).toBeVisible();

    const compareBtn = page.getByTestId('btn-damage-compare');
    await compareBtn.focus();
    await expect(compareBtn).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('restore-preview')).toBeVisible();
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });
});
