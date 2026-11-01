import { expect, test } from '@playwright/test';

/** Fictional intercepted guest reads, not live publishing or backend authorization evidence. */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API-mode intercepted contracts.',
);
test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });

const base = '/api/v1/public/clan-websites/ho-thu';

test('a temporarily failed guest article can be retried without claiming it was removed', async ({
  page,
}, testInfo) => {
  let failArticle = true;
  const calls: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    expect(request.method()).toBe('GET');
    expect(request.headers()).not.toHaveProperty('authorization');
    calls.push(path);
    if (path === base)
      return route.fulfill({
        json: {
          status: 200,
          data: {
            slug: 'ho-thu',
            title: 'Dòng họ thử nghiệm',
            description: 'Trang dùng để kiểm tra giao diện.',
            theme: 'DEFAULT',
          },
        },
      });
    if (path === `${base}/posts/tin-thu`) {
      if (failArticle) return route.fulfill({ status: 500, json: { errorCode: 'INTERNAL_ERROR' } });
      return route.fulfill({
        json: {
          status: 200,
          data: {
            slug: 'tin-thu',
            title: 'Câu chuyện ngày sum họp',
            content: 'Nội dung bài viết đã tải lại từ máy chủ kiểm thử.',
            publishedAt: '2026-10-25T09:00:00',
          },
        },
      });
    }
    return route.fulfill({ status: 404, json: { errorCode: 'UNEXPECTED_TEST_REQUEST' } });
  });
  await page.goto('/families/ho-thu?post=tin-thu');
  // The shared problem panel announces itself as an alert with its title in bold.
  await expect(
    page.getByRole('alert').getByText('Chưa tải được bài viết', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Bài viết không còn hiển thị', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Dòng họ thử nghiệm', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('guest-post-retry.png'), fullPage: true });
  failArticle = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Câu chuyện ngày sum họp', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Nội dung bài viết đã tải lại từ máy chủ kiểm thử.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toHaveCount(0);
  expect([...new Set(calls)]).toEqual([base, `${base}/posts/tin-thu`]);
  expect(errors).toEqual([]);
});

test('a guest article denied or missing still offers a way back without retrying private content', async ({
  page,
}) => {
  for (const status of [403, 404]) {
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === base)
        return route.fulfill({
          json: {
            status: 200,
            data: {
              slug: 'ho-thu',
              title: 'Dòng họ thử nghiệm',
              description: 'Trang dùng để kiểm tra giao diện.',
              theme: 'DEFAULT',
            },
          },
        });
      return route.fulfill({
        status,
        json: { errorCode: status === 403 ? 'ACCESS_DENIED' : 'NOT_FOUND' },
      });
    });
    await page.goto('/families/ho-thu?post=tin-thu');
    await expect(
      page.getByRole('heading', { name: 'Bài viết không còn hiển thị', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Về trang dòng họ', exact: true })).toHaveAttribute(
      'href',
      '/families/ho-thu',
    );
    await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toHaveCount(0);
    await page.unroute('**/api/v1/**');
  }
});

test('the terms and privacy pages opened from the sign-up form are laid out and describe this app', async ({
  page,
  context,
}) => {
  await page.goto('/register');
  for (const [name, says] of [
    ['Điều khoản sử dụng', 'được hệ thống kiểm tra ở mỗi thao tác'],
    ['Chính sách quyền riêng tư', 'được lưu trên hệ thống VietLineage'],
  ] as const) {
    // The links open a new tab, where no sign-in screen has loaded its styles.
    const [legal] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('link', { name: new RegExp(name) }).click(),
    ]);
    await expect(legal.getByRole('heading', { level: 1, name })).toBeVisible();
    const layout = await legal.locator('main.legal-page').evaluate((main) => {
      const style = getComputedStyle(main);
      const article = getComputedStyle(main.querySelector('article')!);
      return {
        maxWidth: style.maxWidth,
        paddingTop: style.paddingTop,
        article: article.paddingTop,
      };
    });
    expect(layout).toEqual({ maxWidth: '960px', paddingTop: '32px', article: '32px' });
    await expect(legal.locator('main')).toContainText(says);
    await expect(legal.locator('main')).not.toContainText('dữ liệu mẫu');
    await expect(legal.locator('main')).not.toContainText('khi tích hợp');
    await legal.close();
  }
});
