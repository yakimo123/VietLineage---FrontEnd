import { expect, test } from '@playwright/test';
import { expectNoSideScroll, go, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');

for (const [route, heading] of [
  ['/dashboard', /./],
  ['/members', /thành viên/i],
  ['/branches', 'Quản lý chi gia phả'],
  ['/events', 'Sự kiện dòng họ'],
  ['/administration/activity', 'Lịch sử hoạt động'],
  ['/family-records', /quan hệ|hồ sơ|gia phả/i],
  ['/trees', /cây gia phả/i],
] as const) {
  test(`${route} remains usable on laptop and narrow screens`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    const rec = recording('owner');
    await serve(page, rec);
    await signIn(page, rec);
    await go(page, route);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    for (const [width, height] of [
      [1024, 768],
      [1280, 720],
      [1366, 768],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await expectNoSideScroll(page);
      const main = page.locator('main');
      expect(
        await main.evaluate((el) => {
          const right = document.documentElement.clientWidth;
          return [...el.querySelectorAll('button, a.button')]
            .filter((item) => {
              const box = item.getBoundingClientRect();
              return (
                box.width > 0 &&
                box.right > right + 1 &&
                !(
                  window.innerWidth <= 760 &&
                  item.closest('.table-wrap, .table-scroll, .members-table-card')
                )
              );
            })
            .map((node) => node.textContent);
        }),
      ).toEqual([]);
      if (route === '/members' && width === 1024) {
        const actions = page.getByRole('columnheader', { name: 'Thao tác' });
        await expect(actions).toBeVisible();
        expect(
          (await actions.boundingBox())!.x + (await actions.boundingBox())!.width,
        ).toBeLessThanOrEqual(width);
      }
      await page.screenshot({ path: info.outputPath(`width-${width}.png`) });
    }
  });
}
