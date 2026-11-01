import { expect, test, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_STITCH_LIVE !== 'true',
  'Opt-in only after starting the dedicated loopback H2 instance and fictional preview seed.',
);
// Never capture login/refresh capabilities in a trace or automatic failure screenshot.
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'reduce',
});
test.setTimeout(90_000);

test.beforeAll(async ({ baseURL, request }) => {
  if (new URL(baseURL ?? '').origin !== 'http://127.0.0.1:5220')
    throw new Error('Use the owned API-mode FE on loopback port 5220, not a shared deployment.');
  const health = await request.get('http://127.0.0.1:18081/actuator/health');
  expect(health.status(), 'Owned local test backend health').toBe(200);
});

async function openSidebar(page: Page, path: string) {
  await page.locator(`.desktop-sidebar a[href="${path}"]`).click();
  await expect(page).toHaveURL(new RegExp(`${path.replaceAll('/', '\\/')}$`));
}

test('Stitch reads real H2 genealogy, preserves exact parents, switches clans and locks on reload', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // No page.route/request interception: all requests use the real local backend.
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('fe-preview-owner@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('TestVietLineage2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button', { name: /Dòng họ Nguyễn — dữ liệu thử/ }).click();
  await openSidebar(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(5);
  await expect(page.locator('.tree-marriage-line')).toHaveCount(2);
  await expect(page.locator('.tree-marriage-line.is-ended')).toHaveCount(1);
  await page.locator('.api-tree-person').filter({ hasText: 'Nguyễn Minh Quân' }).click();
  const family = page.locator('.genealogy-member-panel');
  await expect(family.getByRole('button', { name: 'Trần Thị Ngọc', exact: true })).toBeVisible();
  await expect(family.getByRole('button', { name: 'Lê Thị Lan', exact: true })).toHaveCount(0);
  // A card click also opens its action menu; close it before choosing the next card.
  await page.keyboard.press('Escape');
  await expect(page.locator('.tree-member-menu')).toHaveCount(0);
  await page.locator('.api-tree-person').filter({ hasText: 'Nguyễn Gia Bảo' }).click();
  await expect(family.getByRole('button', { name: 'Lê Thị Lan', exact: true })).toBeVisible();
  await expect(family.getByRole('button', { name: 'Trần Thị Ngọc', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('live-h2-tree-desktop.png'), fullPage: true });

  await openSidebar(page, '/relationships');
  for (const [label, name] of [
    ['Người thứ nhất', 'Nguyễn Minh Quân'],
    ['Người thứ hai', 'Nguyễn Gia Bảo'],
  ] as const) {
    const picker = page.getByRole('combobox', { name: label, exact: true });
    await picker.click();
    await picker.fill(name);
    await page.getByRole('option', { name: new RegExp(name) }).click();
  }
  await page.getByRole('button', { name: 'Tìm quan hệ', exact: true }).click();
  // Current BE vocabulary is deliberately general; keep its answer rather than inventing
  // a more specific term in FE. The independently shown parent profiles remain exact.
  await expect(page.locator('.relationship-conclusion')).toContainText(/cùng một cha hoặc mẹ/i);
  await expect(
    page.locator('.relationship-comparison-person').filter({ hasText: 'Nguyễn Minh Quân' }),
  ).toContainText('Trần Thị Ngọc');
  await expect(
    page.locator('.relationship-comparison-person').filter({ hasText: 'Nguyễn Gia Bảo' }),
  ).toContainText('Lê Thị Lan');

  await openSidebar(page, '/members');
  await expect(
    page.getByRole('heading', { name: 'Danh sách thành viên', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Nguyễn Minh Quân/ }).first()).toBeVisible();
  await expect(page.locator('tbody tr').filter({ hasText: 'Trần Thị Ngọc' })).toContainText(
    'Đã ly hôn',
  );
  await openSidebar(page, '/family-records');
  await expect(page.getByRole('heading', { name: 'Mỗi cuộc đời, một câu chuyện' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Hôn phối/ })).toBeVisible();
  await openSidebar(page, '/donations');
  await expect(page.getByRole('heading', { name: 'Đóng góp dòng họ', exact: true })).toBeVisible();
  await expect(page.getByText('Chưa có đợt đóng góp nào', { exact: true })).toBeVisible();
  await openSidebar(page, '/requests');
  await expect(
    page.getByRole('heading', { name: 'Yêu cầu & phản ánh', exact: true }),
  ).toBeVisible();

  for (const [path, heading] of [
    ['/events', 'Sự kiện dòng họ'],
    ['/notifications', 'Thông báo'],
    ['/settings/privacy', 'Cài đặt tộc hệ'],
    ['/account', 'Hồ sơ cá nhân'],
    ['/heritage', 'Thư viện di sản'],
    ['/subscription', 'Gói dịch vụ'],
  ]) {
    await openSidebar(page, path!);
    await expect(page.getByRole('heading', { name: heading!, exact: true })).toBeVisible();
    await expect(page.locator('main .workspace-skeleton')).toHaveCount(0);
    await expect(
      page.locator('main .workspace-problem--offline, main .workspace-problem--other'),
    ).toHaveCount(0);
  }

  await page.locator('.desktop-sidebar .clan-switcher').click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần — dữ liệu thử/ })
    .click();
  await openSidebar(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(1);
  await expect(page.locator('.api-tree-person')).toContainText('Trần Văn Phúc');
  await expect(page.getByText('Nguyễn Gia Bảo', { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);

  // Memory-only auth is deliberate until the team approves safe session persistence.
  await page.reload();
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ftree$/);
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
});
