import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('unselected Nam bloodline paints at full size and fitted desktop zoom', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Read-only desktop paint diagnostic.');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/tree');
  const path = page.locator('[data-tree-child="nam"]');
  await expect(path).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  for (const mode of ['100', 'fit']) {
    if (mode === 'fit')
      await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
    else await page.locator('#tree-member-nam').scrollIntoViewIfNeeded();
    await expect(path).toHaveAttribute('d', /V/);
    await expect(page.locator('#tree-member-nam')).not.toHaveAttribute('aria-pressed', 'true');
    const diagnostic = await path.evaluate((element) => {
      const current = element as SVGPathElement;
      const style = getComputedStyle(current);
      const box = current.getBoundingClientRect();
      const parent = current.parentElement!;
      const trunk = parent.querySelector('.tree-lineage-trunk') as SVGPathElement;
      const svg = current.ownerSVGElement!;
      const scroll = current.closest('.genealogy-scroll')!;
      const visible = scroll.getBoundingClientRect();
      const middle = current.getPointAtLength(current.getTotalLength() / 2);
      const screenMiddle = new DOMPoint(middle.x, middle.y).matrixTransform(
        current.getScreenCTM()!,
      );
      return {
        d: current.getAttribute('d'),
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        opacity: style.opacity,
        display: style.display,
        visibility: style.visibility,
        lineClass: parent.getAttribute('class'),
        trunk: trunk.getAttribute('d'),
        trunkStyle: {
          stroke: getComputedStyle(trunk).stroke,
          opacity: getComputedStyle(trunk).opacity,
        },
        svgOverflow: getComputedStyle(svg).overflow,
        svgBox: svg.getBoundingClientRect().toJSON(),
        pathBox: box.toJSON(),
        viewport: visible.toJSON(),
        middle: { x: screenMiddle.x, y: screenMiddle.y },
        zoom: (current.closest('.genealogy-tree-scale') as HTMLElement).style.zoom,
      };
    });
    await info.attach(`nam-paint-${mode}.json`, {
      body: JSON.stringify(diagnostic, null, 2),
      contentType: 'application/json',
    });
    await page.locator('.genealogy-scroll').screenshot({
      path: info.outputPath(`nam-paint-${mode}.png`),
      animations: 'disabled',
    });
    expect(diagnostic.stroke).not.toBe('none');
    expect(diagnostic.opacity).toBe('1');
    expect(diagnostic.middle.x).toBeGreaterThan(diagnostic.viewport.left);
    expect(diagnostic.middle.x).toBeLessThan(diagnostic.viewport.right);
    expect(diagnostic.middle.y).toBeGreaterThan(diagnostic.viewport.top);
    expect(diagnostic.middle.y).toBeLessThan(diagnostic.viewport.bottom);
  }
});
