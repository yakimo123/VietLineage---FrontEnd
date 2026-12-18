import { expect, test } from '@playwright/test';
import { answer, go, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixture');

/** A page's own files: the module on the dev server, the hashed script and stylesheet once built. */
const filesOf = (screen: string) => new RegExp(`/${screen}(\\.tsx|-[\\w-]+\\.(js|css))(\\?|$)`);

test('duplicate registration shows the response directly under the email field', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/register', (route) =>
    route.fulfill({ status: 409, json: { status: 409, errorCode: 'DUPLICATE_RESOURCE' } }),
  );
  await page.goto('/register');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Người dùng thử');
  const email = page.getByLabel('Địa chỉ email', { exact: true });
  await email.fill('duplicate@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('RoundEight2026!');
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('RoundEight2026!');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(email).toHaveAccessibleDescription(
    'Email này đã có tài khoản. Đăng nhập hoặc chọn Quên mật khẩu.',
  );
});

test('the short settings address opens the clan privacy settings', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/settings');
  await expect(page).toHaveURL(/\/settings\/privacy$/);
});

test('missing records and branch offer a route back to their list or tree', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /family-members/999999': answer(404, null, 'RESOURCE_NOT_FOUND'),
    'GET /clans/3/events/999999': answer(404, null, 'RESOURCE_NOT_FOUND'),
    'GET /family-trees/3/branches/999999/graph': answer(404, null, 'RESOURCE_NOT_FOUND'),
  });
  await signIn(page, rec);
  await go(page, '/members/999999/edit');
  await page.getByRole('link', { name: 'Về danh sách thành viên' }).click();
  await expect(page).toHaveURL(/\/members$/);
  await go(page, '/events/999999/edit');
  await page.getByRole('link', { name: 'Về danh sách sự kiện' }).click();
  await expect(page).toHaveURL(/\/events$/);
  await go(page, '/tree?view=branches&scopeBranch=999999');
  await expect(page.getByRole('heading', { name: 'Không tìm thấy chi này' })).toBeVisible();
  await page.getByRole('button', { name: 'Xem cả cây' }).click();
  await expect(page).not.toHaveURL(/scopeBranch/);
  await expect(page.locator('.genealogy-scroll')).toBeVisible();
});

test('the unknown route gives guests and signed-in users a useful return link', async ({
  page,
}) => {
  await page.goto('/khong-co-trang-nay');
  await expect(page.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');
  const rec = recording('owner');
  await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/khong-co-trang-nay');
  await expect(page.getByRole('link', { name: 'Về bảng điều khiển' })).toHaveAttribute(
    'href',
    '/dashboard',
  );
});

test('a post manager sees the missing website message after a 404', async ({ page }) => {
  const rec = recording('member');
  const clan = (rec.reads['/clans/3']!.body as { data: Record<string, unknown> }).data;
  await serve(page, rec, {
    'GET /clans/3': answer(200, { ...clan, canManagePosts: true }),
    'GET /clans/3/website': answer(404, null, 'RESOURCE_NOT_FOUND'),
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  await expect(
    page.getByText('Dòng họ chưa có trang. Chủ dòng họ cần tạo trang trước.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Viết bài mới' })).toHaveCount(0);
});

test('the approval queue represents failed loads with unknown counts', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /family-trees/3/proposals': answer(503, null, 'SERVICE_UNAVAILABLE'),
    'GET /clans/3/reports': answer(503, null, 'SERVICE_UNAVAILABLE'),
  });
  await signIn(page, rec);
  await go(page, '/administration/approvals');
  await expect(page.getByRole('tab', { name: 'Đề xuất thay đổi —' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Phản ánh —' })).toBeVisible();
  await expect(page.getByText('Không có đề xuất đang chờ')).toHaveCount(0);
});

test('an offline route load explains how to retry without reloading automatically', async ({
  page,
}) => {
  const rec = recording('owner');
  await serve(page, rec);
  await signIn(page, rec);
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  let documentLoads = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest()) documentLoads += 1;
  });
  await page.route(filesOf('ApiPlatformPage'), (route) => route.abort('internetdisconnected'));
  await go(page, '/platform');
  await expect(page.getByRole('heading', { name: 'Mất kết nối mạng' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tải lại', exact: true })).toBeVisible();
  expect(documentLoads).toBe(0);
});

for (const loss of ['the connection dropped', 'a new release replaced'])
  test(`a page whose files ${loss} loads itself again, once`, async ({ page }) => {
    await page.goto('/login');
    let reloading = false;
    let documentLoads = 0;
    page.on('request', (request) => {
      if (request.isNavigationRequest()) reloading = true;
    });
    page.on('domcontentloaded', () => (documentLoads += 1));
    await page.route(filesOf('LegalPage'), (route) => {
      if (reloading) return route.fallback();
      // The host answers a file name that is gone with the home page, as for any unknown address.
      return loss === 'a new release replaced'
        ? route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
        : route.abort('connectionfailed');
    });
    await go(page, '/legal/terms');
    await expect(page.getByRole('heading', { name: 'Điều khoản sử dụng', level: 1 })).toBeVisible();
    expect(documentLoads).toBe(1);
  });

test('a page whose files stay out of reach stops after one try and offers the button', async ({
  page,
}) => {
  await page.goto('/login');
  let documentLoads = 0;
  page.on('domcontentloaded', () => (documentLoads += 1));
  await page.route(filesOf('LegalPage'), (route) => route.abort('connectionfailed'));
  await go(page, '/legal/terms');
  await expect(page.getByRole('heading', { name: 'Mất kết nối khi mở trang' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tải lại', exact: true })).toBeVisible();
  expect(documentLoads).toBe(1);
});
