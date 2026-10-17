import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop Stitch palette restoration.');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
});

test('selected genealogy cards restore gold on green without changing their dimensions', async ({
  page,
}) => {
  await page.goto('/tree');
  await expect(page.locator('.tree-person--focus')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);

  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
    const target = page.locator('.tree-person:not(.tree-person--focus)').first();
    const targetId = await target.getAttribute('id');
    const before = await target.boundingBox();
    await target.click();
    const selected = page.locator(`#${targetId}`);
    await expect(selected).toHaveAttribute('aria-pressed', 'true');
    await expect(selected).toHaveCSS('background-color', 'rgb(1, 45, 29)');
    await expect(selected).toHaveCSS('border-top-color', 'rgb(198, 146, 46)');
    await expect(selected.locator('strong')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(selected.locator('small')).toHaveCSS('color', 'rgb(244, 213, 141)');
    const after = await selected.boundingBox();
    expect(Math.abs(after!.width - before!.width)).toBeLessThan(0.5);
    expect(Math.abs(after!.height - before!.height)).toBeLessThan(0.5);
    await page.screenshot({
      path: test.info().outputPath(`tree-stitch-palette-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
});

test('event attendance distinguishes warm pending and total metrics from green confirmation', async ({
  page,
}) => {
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/events/gio-to-2026');
    const detail = page.locator('.event-participation-stats-manager');
    await expect(detail).toBeVisible();
    await expect(detail.locator('[data-stat-tone="pending"] strong')).toHaveCSS(
      'color',
      'rgb(136, 91, 37)',
    );
    await expect(detail.locator('[data-stat-tone="total"] strong')).toHaveCSS(
      'color',
      'rgb(136, 91, 37)',
    );
    await expect(detail.locator('[data-stat-tone="attending"] strong')).toHaveCSS(
      'color',
      'rgb(1, 45, 29)',
    );
    await expect(detail.locator('[data-stat-tone="declining"] strong')).toHaveCSS(
      'color',
      'rgb(102, 112, 103)',
    );
    await page.screenshot({
      path: test.info().outputPath(`event-detail-stitch-palette-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });

    await page.goto('/events/gio-to-2026/participants');
    const manager = page.locator('.event-participants-summary');
    await expect(manager).toBeVisible();
    await expect(manager.locator('[data-stat-tone="pending"] strong')).toHaveCSS(
      'color',
      'rgb(136, 91, 37)',
    );
    for (const total of await manager.locator('[data-stat-tone="total"] strong').all()) {
      await expect(total).toHaveCSS('color', 'rgb(136, 91, 37)');
    }
    await expect(manager.locator('[data-stat-tone="attending"] strong')).toHaveCSS(
      'color',
      'rgb(1, 45, 29)',
    );
  }
});

test('generation anchors retain a decorative gold border and legible dark gold label', async ({
  page,
}) => {
  await page.goto('/relationships?view=generations&from=an&to=nam');
  const anchor = page.locator('.relationship-person-anchor');
  await expect(anchor).toHaveCount(1);
  await expect(anchor).toHaveCSS('border-top-color', 'rgb(198, 146, 46)');
  await expect(anchor.locator('.generation-node-label')).toHaveText('Mốc phả hệ');
  await expect(anchor.locator('.generation-node-label')).toHaveCSS(
    'background-color',
    'rgb(136, 91, 37)',
  );
  await expect(anchor.locator('.generation-node-label')).toHaveCSS('color', 'rgb(255, 255, 255)');
});
