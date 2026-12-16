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

test.describe('Feature B & C: Agent scorecard and Guided judge tour', () => {
  test('ui scorecard: counts per agent equal the list, no suggestion below 10 merged or with any reverted, and hostile agent names render as text', async ({
    page,
  }) => {
    await page.goto('/?scenario=home-scorecard');
    const card = page.getByTestId('agent-scorecard');
    await expect(card).toBeVisible();

    const rows = page.getByTestId('scorecard-row');
    await expect(rows).toHaveCount(4);

    // TrustedBot has 12 merged, 0 reverted -> gets suggestion
    const suggestions = page.getByTestId('scorecard-suggestion');
    await expect(suggestions).toHaveCount(1);
    await expect(suggestions.first()).toContainText('TrustedBot: 12 merged, 0 reverted');

    // NearlyBot (9 merged) & FlakyBot (10 merged, 1 reverted) must NOT receive suggestions
    const cardText = await card.innerText();
    expect(cardText).not.toContain('NearlyBot: 9 merged');
    expect(cardText).not.toContain('FlakyBot: 10 merged');

    // Hostile agent name renders as inert text and rejection words show
    expect(cardText).toContain('<img src=x onerror=window.__xssExecuted=true>');
    expect(cardText).toContain('acceptance');
    const xssRun = await page.evaluate(() => Boolean((window as unknown as { __xssExecuted?: boolean }).__xssExecuted));
    expect(xssRun).toBe(false);

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('ui tour: steps tick from existing records, dismiss persists, and page works with storage blocked', async ({
    page,
  }) => {
    await page.goto('/?scenario=home-scorecard');
    const tour = page.getByTestId('judge-tour');
    await expect(tour).toBeVisible();

    await expect(page.getByTestId('tour-step-1')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('tour-step-2')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('tour-step-3')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('tour-step-4')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('tour-step-5')).toHaveAttribute('data-done', 'true');

    // Dismiss persists across reload
    await page.getByTestId('tour-dismiss').click();
    await expect(page.getByTestId('judge-tour')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('judge-tour')).toHaveCount(0);

    // Blocked storage must never break the Home page
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
    });
    await page.goto('/?scenario=home');
    await expect(page.getByTestId('home-root')).toBeVisible();
    await expect(page.getByTestId('judge-tour')).toBeVisible();
    await page.getByTestId('tour-dismiss').click();
    await expect(page.getByTestId('judge-tour')).toHaveCount(0);
  });
});
