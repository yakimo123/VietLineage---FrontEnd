import { expect, test, type Page, type Route } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode intercepted contracts only; not live policy approval.',
);
const user = {
  id: 42,
  email: 'fe-reports-contract@example.test',
  fullName: 'Người kiểm thử phản ánh',
  status: 'ACTIVE',
  emailVerified: true,
  phoneVerified: false,
};
const receipt = {
  id: 30,
  version: 2,
  status: 'PENDING',
  submittedAt: '2026-10-20T08:00:00Z',
  updatedAt: '2026-10-20T08:00:00Z',
  reviewAvailability: 'INDEPENDENT_REVIEW_REQUIRED',
};
const pageData = (content: unknown[]) => ({
  content,
  pageNumber: 0,
  pageSize: 12,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
  last: true,
});
const reply = (route: Route, data: unknown, status = 200) =>
  route.fulfill({ status, json: { status, data } });
async function setup(page: Page, available = false) {
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  const reads: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace('/api/v1', ''),
      method = request.method();
    if (path === '/auth/login')
      return reply(route, {
        accessToken: 'report-contract-only',
        refreshToken: 'report-refresh-only',
        tokenType: 'Bearer',
        expiresIn: 3600,
        user,
      });
    expect(request.headers().authorization).toBe('Bearer report-contract-only');
    if (path === '/users/me') return reply(route, user);
    if (path === '/clans')
      return reply(
        route,
        pageData([{ id: 8, name: 'Dòng họ kiểm thử phản ánh', code: 'REPORT-TEST' }]),
      );
    if (path === '/family-trees') return reply(route, pageData([]));
    if (method === 'GET') reads.push(path);
    if (path === '/reports/me' || (path === '/clans/8/reports' && method === 'GET'))
      return reply(
        route,
        pageData([
          {
            ...receipt,
            status: available ? 'REVIEWING' : 'PENDING',
            reviewAvailability: available ? 'AVAILABLE' : receipt.reviewAvailability,
            contentAvailable: available,
          },
        ]),
      );
    if (path === '/reports/me/30' || path === '/clans/8/reports/30')
      return reply(route, {
        ...receipt,
        status: available ? 'REVIEWING' : 'PENDING',
        reviewAvailability: available ? 'AVAILABLE' : receipt.reviewAvailability,
        ...(available
          ? {
              submittedContent: {
                target: { type: 'CLAN_WEBSITE' },
                reasonCode: 'CONTENT_INACCURACY',
                description: 'Tư liệu cần đối chiếu độc lập.',
                concernsOwner: false,
              },
              review: { reviewerId: 42, currentTargetVersion: 7, reviewedTargetVersion: 7 },
            }
          : {}),
      });
    if (path.endsWith('/history')) return reply(route, []);
    if (method === 'POST' && path === '/clans/8/reports') {
      writes.push({ path, body: request.postDataJSON() });
      return route.fulfill({
        status: 503,
        json: { status: 503, errorCode: 'REPORT_POLICY_UNAVAILABLE' },
      });
    }
    if (method === 'POST' && path.endsWith('/conclusion')) {
      writes.push({ path, body: request.postDataJSON() });
      return route.fulfill({
        status: 409,
        json: { status: 409, errorCode: 'REPORT_TARGET_CHANGED' },
      });
    }
    return route.fulfill({ status: 404, json: { status: 404 } });
  });
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('ReportContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace/);
  await page.getByRole('button', { name: 'Dòng họ kiểm thử phản ánh', exact: false }).click();
  await page.getByRole('button', { name: 'Phản ánh & xử lý', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Phản ánh & kiểm tra độc lập', exact: true }),
  ).toBeVisible();
  return { writes, reads };
}

test('report policy 503 keeps content and UUID for retry, and never claims submitted', async ({
  page,
}) => {
  const state = await setup(page);
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Mô tả cụ thể (10–4.000 ký tự)', exact: true })
    .fill('Tài liệu lịch sử này cần được đối chiếu.');
  await page.getByRole('button', { name: 'Gửi lên máy chủ', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Mô tả cụ thể (10–4.000 ký tự)', exact: true }),
  ).toHaveValue('Tài liệu lịch sử này cần được đối chiếu.');
  await page.getByRole('button', { name: 'Gửi lên máy chủ', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(2);
  expect(state.writes[0]!.body).toEqual(state.writes[1]!.body);
  expect(state.writes[0]!.body.target).toEqual({ type: 'CLAN_WEBSITE' });
  expect(state.writes[0]!.body.requestId).toMatch(/^[\da-f-]{36}$/);
  await expect(page.getByText('Máy chủ đã xác nhận thao tác.', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('unavailable review hides private content, does not request history or expose actions', async ({
  page,
}) => {
  const state = await setup(page);
  await page.getByRole('button', { name: 'Hàng đợi chủ sở hữu', exact: true }).click();
  await page.getByRole('button', { name: /Phản ánh #30/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Chi tiết phản ánh #30', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Cần người kiểm tra độc lập', { exact: false }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhận xem xét', exact: true })).toHaveCount(0);
  await expect(page.getByText('Tư liệu cần đối chiếu độc lập.', { exact: true })).toHaveCount(0);
  expect(state.reads.some((path) => path.endsWith('/history'))).toBe(false);
});

test('target-version conflict preserves conclusion and guards status filter draft loss', async ({
  page,
}) => {
  const state = await setup(page, true);
  await page.getByRole('button', { name: 'Hàng đợi chủ sở hữu', exact: true }).click();
  await page.getByRole('button', { name: /Phản ánh #30/ }).click();
  await page
    .getByRole('textbox', { name: 'Ghi chú (10–2.000 ký tự)', exact: true })
    .fill('Chưa đủ chứng cứ để kết luận chính xác.');
  await page.getByRole('button', { name: 'Gửi kết luận để BE kiểm tra', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Ghi chú (10–2.000 ký tự)', exact: true }),
  ).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
  expect(state.writes[0]!.body).toEqual({
    expectedVersion: 2,
    expectedTargetVersion: 7,
    decision: 'REJECTED',
    outcomeCode: 'INSUFFICIENT_INFORMATION',
    note: 'Chưa đủ chứng cứ để kết luận chính xác.',
  });
  expect(state.writes[0]!.body).not.toHaveProperty('actionReference');
  await page
    .getByRole('combobox', { name: 'Lọc trạng thái', exact: true })
    .selectOption('REJECTED');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Ghi chú (10–2.000 ký tự)', exact: true }),
  ).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
});
