import { expect, test, type Page } from '@playwright/test';
import { answer, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Fictional intercepted API only.');
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });

async function openTree(page: Page) {
  const rec = recording('owner');
  await serve(page, rec, { 'GET /me/subscription-orders': answer(200, paged([])) });
  await signIn(page, rec);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(15);
  await expect(page.locator('.api-tree-canvas.is-growing')).toHaveCount(0);
  const client = await page.context().newCDPSession(page);
  await client.send('Animation.enable');
  await client.send('Animation.setPlaybackRate', { playbackRate: 0.03 });
  return client;
}
const zoomAnimations = (page: Page) =>
  page
    .locator('.api-tree-canvas')
    .evaluate(
      (element) =>
        element
          .getAnimations()
          .filter(
            (animation) =>
              animation.playState === 'running' &&
              animation.effect instanceof KeyframeEffect &&
              animation.effect
                .getKeyframes()
                .some((frame) => String(frame.transform).includes('scale')),
          ).length,
    );

test('turning reduced motion on cancels a running tree zoom immediately', async ({ page }) => {
  await openTree(page);
  await page.getByRole('button', { name: 'Thu nhỏ cây', exact: true }).click();
  await expect.poll(() => zoomAnimations(page)).toBe(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => zoomAnimations(page)).toBe(0);
  await expect(page.locator('.genealogy-zoom')).toContainText('90%');
  await expect(page.locator('.api-tree-person')).toHaveCount(15);
});

test('rapid zoom replaces the previous motion rather than accumulating transforms', async ({
  page,
}) => {
  const client = await openTree(page);
  const middle = () =>
    page.evaluate(() => {
      const view = document.querySelector<HTMLElement>('.genealogy-scroll')!;
      const drawing = document.querySelector<HTMLElement>('.api-tree-canvas')!;
      const viewport = view.getBoundingClientRect();
      const box = drawing.getBoundingClientRect();
      const effectiveZoom = box.width / parseFloat(drawing.style.width);
      return (viewport.left + view.clientLeft + view.clientWidth / 2 - box.left) / effectiveZoom;
    });
  const before = await middle();
  for (let index = 0; index < 3; index++)
    await page.getByRole('button', { name: 'Thu nhỏ cây', exact: true }).click();
  await expect(page.locator('.genealogy-zoom')).toContainText('70%');
  expect(await zoomAnimations(page)).toBeLessThanOrEqual(1);
  await client.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await expect.poll(() => zoomAnimations(page)).toBe(0);
  expect(Math.abs((await middle()) - before)).toBeLessThan(3);
});

test.describe('on a projector-height screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('fitting or re-centring brings the drawing into the window and keeps the zoom buttons', async ({
    page,
  }) => {
    const rec = recording('owner');
    await serve(page, rec, { 'GET /me/subscription-orders': answer(200, paged([])) });
    await signIn(page, rec);
    await go(page, '/tree');
    await expect(page.locator('.api-tree-person')).toHaveCount(15);
    await expect(page.locator('.api-tree-canvas.is-growing')).toHaveCount(0);
    const sight = () =>
      page.evaluate(() => {
        const boxes = [...document.querySelectorAll('.api-tree-person')].map((person) =>
          person.getBoundingClientRect(),
        );
        const top = Math.min(...boxes.map((box) => box.top));
        const bottom = Math.max(...boxes.map((box) => box.bottom));
        const toolbar = document.querySelector('.genealogy-toolbar')!.getBoundingClientRect();
        return {
          drawing: top >= 0 && bottom <= window.innerHeight,
          zoomButtons: toolbar.top >= 0 && toolbar.bottom <= window.innerHeight,
        };
      });
    // The drawing area runs past the bottom of a 720 px screen; the fitted tree sits in its middle.
    await page.getByRole('button', { name: /Vừa màn hình/ }).click();
    await expect.poll(sight).toEqual({ drawing: true, zoomButtons: true });

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.getByRole('button', { name: 'Phóng to cây', exact: true }).click();
    await page.getByRole('button', { name: 'Đưa về người đang chọn' }).click();
    await expect(page.locator('.tree-person--focus').first()).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.genealogy-toolbar')).toBeInViewport({ ratio: 1 });
  });
});
