import { expect, test } from '@playwright/test';
import { expectNoSideScroll, go, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');

const trees = '/family-trees?clanId=3&page=0&size=50';
type Tree = { id: number; name: string };

test('a member can use the tree and directory at phone, tablet and zoomed laptop widths', async ({
  page,
}, info) => {
  const rec = recording('member');
  await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/tree');
  const view = page.getByRole('group', { name: 'Chế độ xem phả đồ' });
  for (const [width, height] of [
    [390, 844],
    [640, 720],
    [768, 768],
    [1093, 614],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ['Sơ đồ', 'Thư mục']) {
      const mode = view.getByRole('button', { name, exact: true });
      await mode.click();
      await expect(mode).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('heading', { name: 'Cây gia phả', level: 1 })).toBeVisible();
      await expectNoSideScroll(page);
    }
    await page.screenshot({ path: info.outputPath(`tree-directory-reader-${width}.png`) });
  }
});

// Laptops at 110–150 % text size land between 1024 and 1280 CSS pixels. The tree switcher only
// appears from two trees on, and that is when the buttons run out of room.
for (const kind of ['one tree', 'two trees', 'a long tree name'] as const)
  for (const [width, height] of [
    [1024, 768],
    [1093, 614],
    [1152, 720],
    [1164, 654],
    [1200, 720],
    [1280, 720],
    [1366, 768],
  ] as const)
    test(`the tree page title stays on one line with its buttons inside: ${kind}, ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const rec = recording('owner');
      const list = (rec.reads[trees]!.body as { data: { content: Tree[]; totalElements: number } })
        .data;
      if (kind !== 'one tree') {
        list.content.push({ ...list.content[0]!, id: 99, name: 'Gia phả chi thứ' });
        list.totalElements = list.content.length;
      }
      list.content[0]!.name =
        kind === 'a long tree name'
          ? 'Gia phả họ Lê Đình — chi trưởng, làng Đông Ngạc, huyện Từ Liêm'
          : 'Gia phả họ Trần';
      await serve(page, rec);
      await signIn(page, rec);
      await go(page, '/tree');
      const heading = page.locator('.genealogy-page-heading');
      await expect(heading.getByRole('group', { name: 'Chế độ xem phả đồ' })).toBeVisible();
      await expect(heading.getByRole('combobox')).toHaveCount(kind === 'one tree' ? 0 : 1);
      await expect(page.locator('.genealogy-scroll')).toBeVisible();
      const seen = await heading.evaluate((element) => {
        const title = element.querySelector('h1')!;
        const line = parseFloat(getComputedStyle(title).lineHeight);
        const edge = element.getBoundingClientRect().right;
        return {
          lines: Math.round(title.getBoundingClientRect().height / line),
          textWidth: Math.round(title.parentElement!.getBoundingClientRect().width),
          overflow: Math.max(
            0,
            ...[...element.querySelectorAll('button, a, select')].map((item) =>
              Math.round(item.getBoundingClientRect().right - edge),
            ),
          ),
        };
      });
      expect(seen.lines).toBe(1);
      // Narrower than this, the line about the tree turns into a column beside the buttons.
      expect(seen.textWidth).toBeGreaterThanOrEqual(200);
      expect(seen.overflow).toBeLessThanOrEqual(0);
      await expectNoSideScroll(page);
    });
