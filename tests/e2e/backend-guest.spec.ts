import { expect, test, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API-mode Vite; intercepted public contracts are not live BE/sharing evidence.',
);

async function expectContained(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await expect(page.locator('.api-guest-header')).toBeVisible();
  await expect(page.locator('.api-guest-footer')).toBeVisible();
}

test('shared member link has a safe Stitch guest frame, not a demo or private-member lookup', async ({
  page,
}) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 500, json: { errorCode: 'UNEXPECTED_TEST_REQUEST' } });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/public/members/vl-minh?v=1');
  await expect(page.getByRole('heading', { name: 'Hồ sơ chia sẻ chưa sẵn sàng' })).toBeVisible();
  await expect(page.getByText('Nguyễn Đình Minh', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Lưu phản ánh|Chia sẻ/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Đăng nhập để tìm hồ sơ' })).toHaveAttribute(
    'href',
    '/login?returnTo=%2Fmembers',
  );
  await expectContained(page);
  expect(
    await page.locator('.api-guest-state').evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
  await page.screenshot({ path: 'test-results/takeover-guest-member-desktop.png', fullPage: true });
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const [status, errorCode, heading] of [
  [503, 'WEBSITE_SHARING_UNAVAILABLE', 'Trang dòng họ chưa mở cho khách'],
  [403, 'ACCESS_DENIED', 'Trang này chỉ dành cho thành viên'],
  [404, 'NOT_FOUND', 'Không tìm thấy trang dòng họ'],
] as const) {
  test(`guest website handles ${status} without substituting a demo clan`, async ({ page }) => {
    const requests: string[] = [];
    await page.route('**/api/v1/**', (route) => {
      requests.push(new URL(route.request().url()).pathname);
      expect(route.request().headers()).not.toHaveProperty('authorization');
      return route.fulfill({ status, json: { errorCode } });
    });
    await page.goto('/families/ho-le-dinh');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Đăng nhập để xem' })).toHaveAttribute(
      'href',
      '/login?returnTo=%2Fwebsite',
    );
    await expect(page.getByText('Dòng họ Nguyễn Đình', { exact: true })).toHaveCount(0);
    // StrictMode may abort/remount a read in development; no other endpoint may be used.
    expect([...new Set(requests)]).toEqual(['/api/v1/public/clan-websites/ho-le-dinh']);
    await expectContained(page);
  });
}

test('guest posts load the next page and retain visible articles on a retryable paging failure', async ({
  page,
}) => {
  let failNextPage = true;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    expect(route.request().headers()).not.toHaveProperty('authorization');
    if (url.pathname === '/api/v1/public/clan-websites/ho-le-dinh')
      return route.fulfill({
        json: {
          status: 200,
          data: {
            slug: 'ho-le-dinh',
            title: 'Họ Lê Đình — dữ liệu kiểm thử',
            description: 'Câu chuyện gia đình từ dữ liệu thử.',
            theme: 'DEFAULT',
          },
        },
      });
    if (url.pathname.endsWith('/posts')) {
      const n = Number(url.searchParams.get('page'));
      if (n === 1 && failNextPage)
        return route.fulfill({ status: 500, json: { errorCode: 'INTERNAL_ERROR' } });
      return route.fulfill({
        json: {
          status: 200,
          data: {
            content: [
              {
                slug: `cau-chuyen-${n + 1}`,
                title: `Câu chuyện thứ ${n + 1}`,
                excerpt: 'Một bài viết của dòng họ.',
                publishedAt: '2026-10-21T09:00:00',
              },
            ],
            pageNumber: n,
            pageSize: 10,
            totalElements: 2,
            totalPages: 2,
            last: n === 1,
          },
        },
      });
    }
    return route.fulfill({ status: 404, json: { errorCode: 'UNEXPECTED_TEST_REQUEST' } });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/families/ho-le-dinh');
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Xem thêm bài viết' }).click();
  await expect(page.getByText('Chưa tải được các bài tiếp theo')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 1' })).toBeVisible();
  failNextPage = false;
  await page.getByRole('button', { name: /Thử lại/ }).click();
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 2' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xem thêm bài viết' })).toHaveCount(0);
  await page.screenshot({
    path: 'test-results/takeover-guest-website-desktop.png',
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
