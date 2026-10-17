import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });

test('family nodes remain complete, symmetric and inside their visible illustration frames', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await expect(page.locator('.home-hero h1')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1920, 1440, 1280, 1100, 1024, 960, 800, 768, 760, 640, 355, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    const geometry = await page.locator('.home-family-illustration').evaluateAll((items) =>
      items.map((item) => {
        const frame = item.closest('.home-tree-art, .home-floating-tree')!;
        const bounds = frame.getBoundingClientRect();
        const children = [...item.querySelectorAll('.home-family-children > span')].map((node) =>
          node.getBoundingClientRect(),
        );
        const parents = [...item.querySelectorAll('.home-family-parents > span')].map((node) =>
          node.getBoundingClientRect(),
        );
        const center = (bounds.left + bounds.right) / 2;
        return {
          compact: item.classList.contains('home-family-compact'),
          frameWidth: bounds.width,
          left:
            Math.min(...children.map((node) => node.left), ...parents.map((node) => node.left)) -
            bounds.left,
          right:
            bounds.right -
            Math.max(...children.map((node) => node.right), ...parents.map((node) => node.right)),
          centered: Math.abs((children[1].left + children[1].right) / 2 - center),
          equalNodes:
            Math.max(...children.map((node) => node.width)) -
            Math.min(...children.map((node) => node.width)),
        };
      }),
    );
    await testInfo.attach(`geometry-${width}`, {
      body: JSON.stringify(geometry),
      contentType: 'application/json',
    });
    for (const item of geometry) {
      expect(item.left, `width ${width}: ${JSON.stringify(item)}`).toBeGreaterThanOrEqual(6);
      expect(item.right, `width ${width}: ${JSON.stringify(item)}`).toBeGreaterThanOrEqual(6);
      expect(item.centered, `width ${width}: ${JSON.stringify(item)}`).toBeLessThan(1);
      expect(item.equalNodes).toBeLessThan(1);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .locator('.home-tree-art')
    .screenshot({ path: testInfo.outputPath('family-frame-1440.png') });
});
