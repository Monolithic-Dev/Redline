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

test.describe('Feature D: PR Review keyboard shortcuts and summary strip', () => {
  test('ui review: j and k move focus between changed blocks, m focuses Merge without merging, shortcuts ignored inside text fields, and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=waiting');
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('detail-root')).toBeVisible();

    const strip = page.getByTestId('review-summary-strip');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText('Medium risk');
    await expect(strip).toContainText('keeps 1 table, 1 mention');
    await expect(strip).toContainText('proposed by Redline Assistant via Rovo');

    const blocks = page.getByTestId('diff-block-item');
    const blockCount = await blocks.count();
    expect(blockCount).toBeGreaterThanOrEqual(2);

    // Move focus between changed blocks with j and k
    await page.keyboard.press('j');
    await expect(blocks.nth(0)).toBeFocused();
    await page.keyboard.press('j');
    await expect(blocks.nth(1)).toBeFocused();
    await page.keyboard.press('k');
    await expect(blocks.nth(0)).toBeFocused();

    // '?' toggles shortcut help cleanly
    await page.keyboard.press('?');
    await expect(page.getByTestId('shortcut-help')).toBeVisible();

    // 'm' focuses Merge button and NEVER merges automatically
    await page.keyboard.press('m');
    await expect(page.getByTestId('btn-merge')).toBeFocused();
    await expect(page.getByTestId('merge-result')).toHaveCount(0);

    // Shortcuts must be ignored while typing inside Reject textarea
    await page.getByTestId('btn-reject').click();
    const rejectInput = page.getByTestId('reject-comment');
    await rejectInput.focus();
    await page.keyboard.type('mjku?');
    await expect(rejectInput).toHaveValue('mjku?');
    await expect(page.getByTestId('btn-merge')).not.toBeFocused();
    await page.keyboard.press('Escape');

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });
});

test.describe('v1.2.0 Win Upgrades: ProposalComposer and Home Governance Dashboard', () => {
  test('ui composer: creates a proposal on any issue without Rovo and opens diff + Merge cleanly', async ({
    page,
  }) => {
    await page.goto('/?scenario=empty');
    await page.getByTestId('btn-open-composer').click();
    await expect(page.getByTestId('proposal-composer')).toBeVisible();

    await page.getByTestId('composer-rationale').fill('Add rollout checklist for QA');
    await page.getByTestId('composer-markdown').fill('## Rollout check\n- Smoke check passed');
    await page.getByTestId('btn-composer-submit').click();

    await expect(page.getByTestId('detail-root')).toBeVisible();
    await expect(page.getByTestId('detail-rationale')).toContainText('Add rollout checklist for QA');
    await expect(page.getByTestId('btn-merge')).toBeEnabled();

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
  });

  test('ui home dashboard: displays KPI strip, filters activity by agent & status, triggers router.open, and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=home-scorecard');
    await expect(page.getByTestId('home-kpis')).toBeVisible();
    await expect(page.getByTestId('kpi-merged')).toHaveText('30');
    await expect(page.getByTestId('kpi-undone')).toHaveText('2');
    await expect(page.getByTestId('kpi-protected')).toHaveText('2');

    await expect(page.getByTestId('home-activity')).toBeVisible();
    const initialCount = await page.getByTestId('activity-row').count();
    expect(initialCount).toBeGreaterThan(0);

    await page.getByTestId('filter-status').selectOption('reverted');
    const revertedCount = await page.getByTestId('activity-row').count();
    expect(revertedCount).toBe(1);

    await page.getByTestId('filter-status').selectOption('all');
    await page.getByTestId('filter-agent').selectOption('TrustedBot');
    const botRows = await page.getByTestId('activity-row').count();
    expect(botRows).toBe(12);

    await page.getByTestId('btn-copy-mcp').click();
    await expect(page.getByTestId('btn-copy-mcp')).toContainText('Copied');

    await page.getByTestId('btn-open-sample-SW-12').click();
    const lastNav = await page.evaluate(
      () => (window as unknown as { __redlineLastNav?: string }).__redlineLastNav
    );
    expect(lastNav).toBe('/browse/SW-12');

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
  });

  test('ui proposal detail v1.3: displays AST context bar, toggles side-by-side diff, expands verification token proof, and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=waiting');
    await page.getByTestId('proposal-open').first().click();

    await expect(page.getByTestId('ast-context-bar')).toBeVisible();
    await expect(page.getByTestId('ast-context-bar')).toContainText('blocks');
    await expect(page.getByTestId('ast-context-bar')).toContainText('table');

    await page.getByTestId('btn-diff-split').click();
    await expect(page.locator('.rl-diff-split').first()).toBeVisible();
    await expect(page.locator('.rl-diff-split').first()).toContainText('Before');
    await expect(page.locator('.rl-diff-split').first()).toContainText('After (Proposed)');
    await expect(page.locator('.rl-diff-split').first().locator('.rl-diff-split__col').first().locator('del', { hasText: 'clck' })).toHaveText('clck');
    await expect(page.locator('.rl-diff-split').first().locator('.rl-diff-split__col').nth(1).locator('ins', { hasText: 'Pay' })).toHaveText('Pay');

    const splitAxe = await new AxeBuilder({ page }).analyze();
    expect(splitAxe.violations).toEqual([]);

    await page.getByTestId('btn-diff-inline').click();
    await expect(page.locator('.rl-diff-split')).toHaveCount(0);

    const proof = page.getByTestId('token-proof-disclosure');
    await proof.locator('summary').click();
    await expect(proof.locator('.rl-token-code').first()).toBeVisible();
    await expect(proof.locator('.rl-token-code').first()).toContainText('→');

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
  });

  test('ui composer v1.3: populates target block from clickable AST block chips, supports delete_block mode, and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=waiting');
    await page.getByTestId('btn-open-composer').click();

    const picker = page.getByTestId('composer-block-picker');
    await expect(picker).toBeVisible();

    await page.getByTestId('composer-mode').selectOption('replace_text');
    await picker.locator('button').first().click();
    const populatedFind = await page.getByTestId('composer-find').inputValue();
    expect(populatedFind.length).toBeGreaterThan(0);

    await page.getByTestId('composer-rationale').fill('Clarify repro steps using AST chip');
    await page.getByTestId('composer-replace').fill('Updated repro step text');
    await page.getByTestId('btn-composer-submit').click();
    await expect(page.getByTestId('detail-diff')).toBeVisible();
    const sentPayload = await page.evaluate(
      () => (window as unknown as { __redlineLastPropose?: { changes?: Array<{ blockRef?: string; targetBlockRef?: string }> } }).__redlineLastPropose
    );
    expect(sentPayload?.changes?.[0]?.blockRef).toMatch(/^b0-/);
    expect(sentPayload?.changes?.[0]?.targetBlockRef).toBeUndefined();

    await page.goto('/?scenario=waiting');
    await page.getByTestId('btn-open-composer').click();
    await page.getByTestId('composer-mode').selectOption('delete_block');
    await page.getByTestId('composer-block-picker').locator('button').first().click();
    await expect(page.getByTestId('composer-find')).toHaveValue(/^b0-/);

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);

    await page.getByTestId('composer-rationale').fill('Remove obsolete intro block');
    await page.getByTestId('btn-composer-submit').click();
    await expect(page.getByTestId('detail-diff')).toBeVisible();
  });

  test('ui home v1.3: displays scorecard confidence, real App ID MCP endpoint, copies Rovo prompt, and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=home-scorecard');
    await expect(page.getByTestId('scorecard-confidence')).toContainText('reviewed merges across');
    await expect(page.getByTestId('mcp-endpoint-url')).toHaveText(
      'https://mcp.atlassian.com/forge/93f38277-cb71-47e2-9650-942ea78f5dc2'
    );

    await page.getByTestId('btn-copy-rovo').click();
    await expect(page.getByTestId('btn-copy-rovo')).toHaveText('Copied Rovo prompt');

    await page.getByTestId('btn-copy-mcp').click();
    await expect(page.getByTestId('btn-copy-mcp')).toHaveText('Copied CLI command');

    await page.getByTestId('btn-copy-mcp-json').click();
    await expect(page.getByTestId('btn-copy-mcp-json')).toHaveText('Copied MCP JSON');

    await expect(page.getByTestId('agent-safety-badge')).toContainText('0 merge tools exposed');
    await expect(page.getByTestId('agent-tool-chips')).toContainText('read_issue_for_edit');

    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
  });

  test('ui v1.4: Home Test-2 sample scenarios, IssuePanel peer collision radar, blast-radius bar, merge receipt, and passes axe', async ({
    page,
  }) => {
    await page.goto('/?scenario=home-scorecard');
    await page.getByTestId('btn-home-sample-basic-SW-12').click();
    await expect(page.getByTestId('sample-result')).toContainText('Applied basic scenario on SW-12');
    await page.getByTestId('btn-home-sample-rebase-SW-12').click();
    await expect(page.getByTestId('sample-result')).toContainText('Applied rebase scenario on SW-12');
    await page.getByTestId('btn-home-sample-conflict-SW-12').click();
    await expect(page.getByTestId('sample-result')).toContainText('Applied conflict scenario on SW-12');
    const homeAxe = await new AxeBuilder({ page }).analyze();
    expect(homeAxe.violations).toEqual([]);

    await page.goto('/?scenario=peer-overlap');
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('blast-radius-bar')).toContainText('untouched block(s) preserved byte-for-byte');
    await expect(page.getByTestId('peer-collision-radar')).toBeVisible();
    await expect(page.getByTestId('peer-collision-radar')).toContainText('Claude MCP');
    await expect(page.getByTestId('peer-order-this-first')).toContainText('merge this proposal first');
    await expect(page.getByTestId('confidence-checklist')).toBeVisible();
    const peerAxe = await new AxeBuilder({ page }).analyze();
    expect(peerAxe.violations).toEqual([]);

    await page.goto('/?scenario=conflict');
    await page.getByTestId('proposal-open').first().click();
    await page.getByTestId('btn-copy-revision-prompt').click();
    await expect(page.getByTestId('btn-copy-revision-prompt')).toHaveText('Copied revision prompt');
    await page.getByTestId('btn-revise-composer').click();
    await expect(page.getByTestId('proposal-composer')).toBeVisible();
    await expect(page.getByTestId('composer-rationale')).toHaveValue(/^Revise:/);
    const revAxe = await new AxeBuilder({ page }).analyze();
    expect(revAxe.violations).toEqual([]);

    await page.goto('/?scenario=merged');
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('merge-receipt-card')).toBeVisible();
    await page.getByTestId('btn-copy-receipt').click();
    await expect(page.getByTestId('btn-copy-receipt')).toHaveText('Copied merge receipt');
    const receiptAxe = await new AxeBuilder({ page }).analyze();
    expect(receiptAxe.violations).toEqual([]);
  });
});
