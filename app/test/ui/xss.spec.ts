import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __xssExecuted?: boolean;
  }
}

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

test.describe('E-I07 E-E13: Hostile XSS payloads render as inert text', () => {
  test('ui xss: the corpus of about 15 payloads renders as text, fires no dialog and sets no sentinel', async ({
    page,
  }) => {
    const corpus: string[] = JSON.parse(
      readFileSync(resolve(process.cwd(), 'test/fixtures/xss.json'), 'utf8')
    );
    expect(corpus.length).toBeGreaterThanOrEqual(15);

    const dialogTriggered: string[] = [];
    page.on('dialog', async (d) => {
      dialogTriggered.push(d.message());
      await d.dismiss();
    });

    await page.goto('/?scenario=xss');
    await expect(page.getByTestId('proposal-card').first()).toBeVisible();
    await page.getByTestId('proposal-open').first().click();
    await expect(page.getByTestId('detail-root')).toBeVisible();

    const executed = await page.evaluate(() => Boolean(window.__xssExecuted));
    expect(executed).toBe(false);
    expect(dialogTriggered).toEqual([]);

    const unsafeAudit = await page.evaluate((allowed) => {
      const imgsOrEmbeds = document.querySelectorAll(
        'img, svg, iframe, script[src=""], [onerror], [onload], [onmouseover]'
      ).length;
      const unsafeLinks = Array.from(document.querySelectorAll('a[href]'))
        .map((a) => (a.getAttribute('href') ?? '').trim())
        .filter((href) => {
          try {
            const parsed = new URL(href, window.location.href);
            return !allowed.includes(parsed.protocol);
          } catch {
            return true;
          }
        });
      return { imgsOrEmbeds, unsafeLinks };
    }, Array.from(ALLOWED_LINK_PROTOCOLS));

    expect(unsafeAudit.imgsOrEmbeds).toBe(0);
    expect(unsafeAudit.unsafeLinks).toEqual([]);

    const bodyText = await page.getByTestId('detail-root').innerText();
    expect(bodyText).toContain(corpus[0]);
    expect(bodyText).toContain('javascript:alert(1)');
    expect(bodyText).toContain('{{constructor.constructor');
  });
});
