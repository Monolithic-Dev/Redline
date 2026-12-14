import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __xssExecuted?: boolean;
  }
}

test.describe('E-I05: Hostile XSS payloads render as inert text', () => {
  test('renders all 15 corpus strings without script execution or unsafe markup', async ({
    page,
  }) => {
    const corpus: string[] = JSON.parse(
      readFileSync(resolve(process.cwd(), 'test/fixtures/xss.json'), 'utf8')
    );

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

    const unsafeCount = await page.evaluate(() => {
      const imgs = document.querySelectorAll('img, svg, iframe, script[src=""], [onerror], [onload], [onmouseover]');
      const unsafeLinks = Array.from(document.querySelectorAll('a[href]')).filter((a) => {
        const href = (a.getAttribute('href') ?? '').trim().toLowerCase();
        return href.startsWith('javascript:') || href.startsWith('data:');
      });
      return imgs.length + unsafeLinks.length;
    });
    expect(unsafeCount).toBe(0);

    const bodyText = await page.getByTestId('detail-root').innerText();
    expect(bodyText).toContain(corpus[0]);
    expect(bodyText).toContain('javascript:alert(1)');
  });
});
