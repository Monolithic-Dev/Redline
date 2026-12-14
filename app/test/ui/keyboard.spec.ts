import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('E-I06: Keyboard navigation and dialog Escape behavior', () => {
  test('navigates list to detail via keyboard, closes revert dialog on Escape, and has no axe violations', async ({
    page,
  }) => {
    await page.goto('/?scenario=merged');
    await expect(page.getByTestId('panel-root')).toBeVisible();

    const openBtn = page.getByTestId('proposal-open').first();
    await openBtn.focus();
    await expect(openBtn).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('detail-root')).toBeVisible();
    const detailHeading = page.getByTestId('detail-rationale');
    await expect(detailHeading).toBeFocused();

    const undoBtn = page.getByTestId('btn-undo');
    await undoBtn.focus();
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('revert-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('revert-dialog')).toHaveCount(0);

    await page.getByTestId('panel-tab-history').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('panel-empty')).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });
});
