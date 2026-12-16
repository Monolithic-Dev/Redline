import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SETTINGS_URL = 'http://127.0.0.1:4174/';

test.describe('T-E05 Settings page UI (S7, S8)', () => {
  test('ui settings: non-admin sees disabled controls and the notice', async ({ page }) => {
    await page.goto(`${SETTINGS_URL}?scenario=non-admin`);
    await expect(page.getByTestId('settings-root')).toBeVisible();
    await expect(page.getByTestId('settings-root')).toContainText(
      'Only project admins can change these settings.'
    );

    await expect(page.getByTestId('settings-allow-self-merge')).toBeDisabled();
    await expect(page.getByTestId('settings-safety-net')).toBeDisabled();
    await expect(page.getByTestId('settings-damage-pct')).toBeDisabled();
    await expect(page.getByTestId('settings-retention')).toBeDisabled();
    await expect(page.getByTestId('btn-settings-save')).toBeDisabled();
    await expect(page.getByTestId('btn-purge-all')).toBeDisabled();
    await expect(page.getByTestId('diagnostics-run')).toBeDisabled();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('ui settings: purge all stays disabled until DELETE is typed and the progress text shows', async ({
    page,
  }) => {
    await page.goto(`${SETTINGS_URL}?scenario=purge-paged`);
    await expect(page.getByTestId('settings-root')).toBeVisible();

    const purgeBtn = page.getByTestId('btn-purge-all');
    await expect(purgeBtn).toBeDisabled();

    await page.getByTestId('purge-confirm').fill('DEL');
    await expect(purgeBtn).toBeDisabled();

    await page.getByTestId('purge-confirm').fill('DELETE');
    await expect(purgeBtn).toBeEnabled();

    await purgeBtn.click();
    await expect(page.getByTestId('settings-root')).toContainText('Deleted');

    await page.getByTestId('btn-backfill').click();
    await expect(page.getByTestId('settings-root')).toContainText('Protected');
    await expect(page.getByTestId('settings-root')).toContainText('of up to 200');

    await page.getByTestId('diagnostics-run').click();
    await expect(page.getByTestId('diagnostics-result')).toBeVisible();
    await expect(page.getByTestId('diagnostics-result')).toContainText('kvs');
    await expect(page.getByTestId('diagnostics-result')).toContainText('jira-read');
    await expect(page.getByTestId('diagnostics-result')).toContainText('permissions');

    // Validation marks field on invalid number
    await page.getByTestId('settings-damage-pct').fill('4');
    await page.getByTestId('btn-settings-save').click();
    await expect(page.getByTestId('settings-root')).toContainText('from 5 to 100');
  });

  test('ui settings: the limits text equals submission section 6', async ({ page }) => {
    const submission = readFileSync(
      resolve(process.cwd(), '../docs/submission.md'),
      'utf8'
    );

    await page.goto(`${SETTINGS_URL}?scenario=admin`);
    await page.getByTestId('limits-link').click();
    const content = await page.getByTestId('limits-content').innerText();

    const exactParagraph =
      "Redline reviews changes that come through it. It cannot block edits made in Jira's editor, by automation, by other apps or by Atlassian's own tools; for protected issues it flags large losses afterwards.";
    expect(submission).toContain(exactParagraph);
    expect(content).toContain(exactParagraph);

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('ui settings: audit summary lists each merged changeset with proposer, agent and approver', async ({
    page,
  }) => {
    await page.goto(`${SETTINGS_URL}?scenario=admin`);
    await expect(page.getByTestId('btn-audit-report')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('btn-audit-report').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('-audit-report.md');

    const preview = page.getByTestId('audit-report-preview');
    await expect(preview).toBeVisible();
    await expect(page.getByTestId('audit-row')).toHaveCount(2);

    const text = await preview.innerText();
    expect(text).toContain('SW-12');
    expect(text).toContain('TrustedBot');
    expect(text).toContain('Rk');
    expect(text).toContain('Alex Reviewer');
    expect(text).toContain('merged');
    expect(text).toContain('Sam Lead');
    expect(text).toContain('reverted');
    expect(text).not.toContain('valueJson');

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });
});
