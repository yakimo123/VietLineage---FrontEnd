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
    await page.getByRole('button', { name: 'Phóng to cây', exact: true }).click();
  await expect(page.locator('.genealogy-zoom')).toContainText('130%');
  expect(await zoomAnimations(page)).toBeLessThanOrEqual(1);
  await client.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await expect.poll(() => zoomAnimations(page)).toBe(0);
  expect(Math.abs((await middle()) - before)).toBeLessThan(3);
});

test('member detail panel stays hidden on initial tree open, opens on selection, and closes cleanly', async ({
  page,
}) => {
  await openTree(page);
  await expect(page.locator('.genealogy-member-panel')).toHaveCount(0);
  await page.locator('.api-tree-person').first().click();
  await expect(page.locator('.genealogy-member-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.genealogy-member-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Đóng bảng thông tin thành viên', exact: true }).click();
  await expect(page.locator('.genealogy-member-panel')).toHaveCount(0);
});

test.describe('on a projector-height screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('fitting or re-centring brings the drawing into the window and keeps the zoom buttons', async ({
    page,
  }, testInfo) => {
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
    // Keep the whole drawing area within the laptop window, not just a short tree within it.
    await expect(page.locator('.genealogy-body')).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: /Vừa màn hình/ }).click();
    await expect.poll(sight).toEqual({ drawing: true, zoomButtons: true });
    await page.screenshot({ path: testInfo.outputPath('tree-fit-1280x720.png') });

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.getByRole('button', { name: 'Phóng to cây', exact: true }).click();
    await page.getByRole('button', { name: 'Đưa về người đang chọn' }).click();
    await expect(page.locator('.tree-person--focus').first()).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.genealogy-toolbar')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('tree-selected-1280x720.png') });
  });

  test('a tall six-generation line fits the laptop window with its toolbar and keeps a stable height', async ({
    page,
  }, testInfo) => {
    const rec = recording('owner');
    const graph = (
      rec.reads['/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20']!
        .body as { data: { nodes: { id: number }[] } }
    ).data;
    const nodes = graph.nodes.slice(0, 6).map((person, index) => ({
      ...person,
      generationLevel: index + 1,
    }));
    const edges = nodes.slice(1).map((person, index) => ({
      id: 900 + index,
      version: 0,
      fromMemberId: nodes[index]!.id,
      toMemberId: person.id,
      type: 'PARENT_CHILD',
      kind: 'BIOLOGICAL',
      role: 'FATHER',
    }));
    await serve(page, rec, {
      'GET /me/subscription-orders': answer(200, paged([])),
      'GET /family-trees/3/graph': answer(200, { ...graph, nodes, edges }),
    });
    await signIn(page, rec);
    await go(page, '/tree');
    const cards = page.locator('.api-tree-person');
    await expect(cards).toHaveCount(6);
    await expect(page.locator('.api-tree-canvas.is-growing')).toHaveCount(0);
    await page.getByRole('button', { name: /Vừa màn hình/ }).click();
    for (const card of await cards.all()) await expect(card).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.genealogy-toolbar')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.genealogy-body')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('tree-six-generations-1280x720.png') });

    const height = () =>
      page.locator('.genealogy-body').evaluate((body) => body.getBoundingClientRect().height);
    const before = await height();
    await page.evaluate(() => window.scrollTo({ top: 50, behavior: 'instant' }));
    await page.setViewportSize({ width: 1290, height: 720 });
    await expect.poll(async () => Math.abs((await height()) - before)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Chú thích', exact: true }).click();
    await page.getByText('Cách đọc sơ đồ', { exact: true }).click();
    const note = page.locator('.api-tree-reading-note');
    await expect(note).toBeInViewport({ ratio: 1 });
    await expect(note).toContainText('Đời 1 là người đứng đầu cây');
    await expect(note).toContainText('ông bà cố (tằng tổ)');
    await expect(note).toContainText('ông bà sơ (cao tổ)');
  });
});
