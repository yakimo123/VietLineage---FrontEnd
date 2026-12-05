import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';

/**
 * Gói dịch vụ (BE a87a395, module subscription + VNPay sandbox) over the recorded clan. Shapes
 * follow the answers that BE gave on the Docker stack; payment itself is never simulated.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);

const clanId = 3;
const plan = {
  id: 1,
  code: 'SANDBOX_30D',
  name: 'Gói 30 ngày',
  description: 'Gói thử nghiệm cho dòng họ.',
  price: 12000,
  currency: 'VND',
  durationDays: 30,
  maxTrees: 200,
  maxMembers: 200000,
  version: 4,
};
const free = {
  clanId,
  planCode: 'FREE',
  startsAt: null,
  endsAt: null,
  maxTrees: 100,
  maxMembers: 100000,
};
const order = (state: string, paymentUrl: string | null = null) => ({
  id: 41,
  clanId,
  orderCode: 'S7f1c2d3e4b5a6978',
  planCode: plan.code,
  amount: 12000,
  currency: 'VND',
  state,
  version: 1,
  paymentExpiresAt: '2026-10-22T03:34:41Z',
  paymentUrl,
});
const gateway = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_TxnRef=S7f1c2d3e4b5a6978';

function reads(owner: boolean, extra: Record<string, Handler> = {}) {
  return {
    'GET /subscriptions': answer(200, [plan]),
    [`GET /clans/${clanId}/subscription`]: answer(200, free),
    [`GET /clans/${clanId}/subscription/usage`]: owner
      ? answer(200, {
          subscription: free,
          treeCount: 2,
          memberCount: 12,
          treesExceeded: false,
          membersExceeded: false,
        })
      : answer(403, null, 'ACCESS_DENIED'),
    'GET /me/subscription-orders': answer(200, paged([])),
    [`GET /clans/${clanId}/subscription-orders`]: answer(200, paged([])),
    // Restoration-only packages (BE 3423481) are created by the platform admin: none on sale yet.
    'GET /restoration-packages': answer(200, []),
    ...extra,
  };
}

async function openPlans(page: Page) {
  await go(page, '/subscription');
  await expect(page.getByRole('heading', { name: 'Gói dịch vụ', exact: true })).toBeVisible();
}

test('owner sees the free tier, usage and plans; a closed VNPay is explained and creates nothing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  const posts: { key: string | undefined; body: unknown }[] = [];
  const traffic = await serve(
    page,
    rec,
    reads(true, {
      [`POST /clans/${clanId}/subscription-orders`]: (route, call) => {
        posts.push({ key: call.headers['idempotency-key'], body: call.body });
        return route.fulfill({
          status: 503,
          json: envelope(503, null, 'SUBSCRIPTION_PAYMENT_UNAVAILABLE'),
        });
      },
    }),
  );
  const problems = watchConsole(page);
  await signIn(page, rec);
  await expect(page.locator('aside.desktop-sidebar')).not.toContainText(
    'Gói dịch vụĐang hoàn thiện',
  );
  await openPlans(page);
  const current = page.getByRole('region', { name: 'Gói hiện tại' });
  await expect(current).toContainText('Miễn phí');
  await expect(current).toContainText('tối đa 100 cây gia phả và 100.000 hồ sơ');
  await expect(page.locator('.api-subscription-usage')).toContainText('2/ 100 cây');
  await expect(page.locator('.api-subscription-usage')).toContainText('12/ 100.000 hồ sơ');
  const card = page.locator('.subscription-plan').filter({ hasText: 'Gói 30 ngày' });
  await expect(card).toContainText('12.000');
  await expect(card).toContainText('/ 30 ngày');
  await expect(card).toContainText('Tối đa 200 cây gia phả');
  await card.getByRole('button', { name: 'Mua gói này' }).click();
  const dialog = page.getByRole('dialog', { name: /Mua gói cho/ });
  const pay = dialog.getByRole('button', { name: 'Tạo đơn thanh toán' });
  await expect(pay).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await pay.click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Thanh toán chưa được bật trên hệ thống này nên chưa tạo đơn nào',
  );
  await expect(page).toHaveURL(/\/subscription$/);
  expect(posts).toHaveLength(1);
  expect(posts[0]!.body).toEqual({ planCode: 'SANDBOX_30D', planVersion: 4 });
  expect(posts[0]!.key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  await dialog.getByRole('button', { name: 'Để sau' }).click();
  await expect(card.getByRole('button', { name: 'Mua gói này' })).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Các gói đang bán' })).toContainText(
    'Thanh toán chưa được bật trên hệ thống này',
  );
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
  expect(problems).toEqual([]);
});

test('a created order leaves only for the VNPay gateway; any other link is refused', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  let paymentUrl = 'https://payments.example.test/pay?vnp_TxnRef=S7f1c2d3e4b5a6978';
  await serve(
    page,
    rec,
    reads(true, {
      [`POST /clans/${clanId}/subscription-orders`]: (route) =>
        route.fulfill({ status: 201, json: envelope(201, order('PENDING', paymentUrl)) }),
    }),
  );
  await page.route('https://sandbox.vnpayment.vn/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>VNPay sandbox</h1>' }),
  );
  await signIn(page, rec);
  await openPlans(page);
  const card = page.locator('.subscription-plan').filter({ hasText: 'Gói 30 ngày' });
  await card.getByRole('button', { name: 'Mua gói này' }).click();
  const dialog = page.getByRole('dialog', { name: /Mua gói cho/ });
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Tạo đơn thanh toán' }).click();
  await expect(dialog.getByRole('alert')).toContainText('không thuộc cổng đã duyệt');
  await expect(page).toHaveURL(/\/subscription$/);
  paymentUrl = gateway;
  await dialog.getByRole('button', { name: 'Tạo đơn thanh toán' }).click();
  await expect(page).toHaveURL(/^https:\/\/sandbox\.vnpayment\.vn\/paymentv2\/vpcpay\.html/);
});

test('SePay checkout shows transfer details and resumes the pending order', async ({ page }) => {
  const rec = recording('owner');
  const sepay = {
    ...order('PENDING'),
    orderCode: 'VLS0123456789ABCDEF',
    paymentProvider: 'SEPAY',
    transfer: {
      environment: 'SANDBOX',
      bankCode: 'MB',
      accountNumber: '0000123456',
      holderName: 'LE QUANG HUNG',
      amount: 12000,
      transferContent: 'VLS0123456789ABCDEF',
      qrUrl: 'https://vietqr.app/img?acc=0000123456&bank=MB&amount=12000',
    },
  };
  let created = false;
  await serve(
    page,
    rec,
    reads(true, {
      [`POST /clans/${clanId}/subscription-orders`]: (route) => {
        created = true;
        return route.fulfill({ status: 201, json: envelope(201, sepay) });
      },
      [`GET /clans/${clanId}/subscription-orders`]: (route) =>
        route.fulfill({ status: 200, json: envelope(200, paged(created ? [sepay] : [])) }),
      [`GET /clans/${clanId}/subscription-orders/${sepay.id}`]: answer(200, sepay),
    }),
  );
  await signIn(page, rec);
  await openPlans(page);
  await page
    .locator('.subscription-plan')
    .filter({ hasText: 'Gói 30 ngày' })
    .getByRole('button', { name: 'Mua gói này' })
    .click();
  const dialog = page.getByRole('dialog', { name: /Mua gói cho/ });
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Tạo đơn thanh toán' }).click();
  const transfer = page.getByRole('region', { name: 'Thông tin chuyển khoản mua gói' });
  await expect(transfer).not.toContainText(/SePay|webhook|Test Mode|máy chủ/i);
  await expect(transfer).toContainText('0000123456');
  await expect(transfer).toContainText('VLS0123456789ABCDEF');
  await expect(transfer.getByRole('img', { name: 'Mã QR chuyển khoản mua gói' })).toBeVisible();
  await transfer.getByRole('button', { name: 'Đóng thông tin chuyển khoản' }).click();
  await page.getByRole('button', { name: 'Tiếp tục thanh toán' }).click();
  await expect(transfer).toContainText('0000123456');
});

test('back from VNPay, the page waits for the server, drops vnp_ params and refreshes the plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  // The test flips this once the waiting state is on screen: the page must keep reading.
  let paid = false;
  await serve(
    page,
    rec,
    reads(true, {
      'GET /me/subscription-orders': (route) =>
        route.fulfill({
          status: 200,
          json: envelope(200, paged([order(paid ? 'PAID' : 'PENDING', paid ? null : gateway)])),
        }),
      [`GET /clans/${clanId}/subscription-orders`]: (route) =>
        route.fulfill({
          status: 200,
          json: envelope(200, paged([order(paid ? 'PAID' : 'PENDING', paid ? null : gateway)])),
        }),
      [`GET /clans/${clanId}/subscription`]: (route) =>
        route.fulfill({
          status: 200,
          json: envelope(
            200,
            paid
              ? {
                  ...free,
                  planCode: plan.code,
                  startsAt: '2026-10-22T03:20:00Z',
                  endsAt: '2026-11-21T03:20:00Z',
                  maxTrees: 200,
                  maxMembers: 200000,
                }
              : free,
          ),
        }),
    }),
  );
  await signIn(page, rec);
  await go(
    page,
    '/subscription?vnp_TxnRef=S7f1c2d3e4b5a6978&vnp_ResponseCode=00&vnp_SecureHash=abc123',
  );
  await expect(page).toHaveURL(/\/subscription$/);
  const notice = page.locator('.api-subscription-return');
  await expect(notice).toContainText('Đang chờ xác nhận thanh toán với VietLineage');
  // The vnp_ answer says nothing until the server's own order turns PAID.
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toContainText('Miễn phí');
  paid = true;
  await expect(notice).toContainText('VietLineage đã nhận thanh toán, gói đã được kích hoạt', {
    timeout: 12_000,
  });
  const current = page.getByRole('region', { name: 'Gói hiện tại' });
  await expect(current).toContainText('Gói 30 ngày');
  await expect(current).toContainText('Hiệu lực từ');
  await expect(page.locator('.subscription-history')).toContainText('Đã thanh toán');
});

test('back from VNPay after the in-memory session ended, sign-in leads back to the same order', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  await serve(
    page,
    rec,
    reads(true, {
      'GET /me/subscription-orders': answer(200, paged([order('PAID')])),
      [`GET /clans/${clanId}/subscription-orders`]: answer(200, paged([order('PAID')])),
    }),
  );
  // VNPay sends the browser back with a full page load, which ends the session kept in memory.
  await signIn(page, rec, {
    start: '/subscription?vnp_TxnRef=S7f1c2d3e4b5a6978&vnp_ResponseCode=00&vnp_SecureHash=abc123',
    landing: /\/subscription(\?|$)/,
  });
  await expect(page).toHaveURL(/\/subscription$/);
  await expect(page.locator('.api-subscription-return')).toContainText(
    'VietLineage đã nhận thanh toán, gói đã được kích hoạt',
  );
  await expect(page.getByRole('button', { name: 'Mở dòng họ của đơn' })).toHaveCount(0);
  // A paid order has no payment deadline left to show in the history (V8).
  const row = page.locator('.subscription-table-wrap tbody tr').first();
  await expect(row).toContainText('Đã thanh toán');
  await expect(row.locator('td').last()).toHaveText('—');
});

test('an order paid for another clan says so instead of claiming the open clan changed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  await serve(
    page,
    rec,
    reads(true, {
      'GET /me/subscription-orders': answer(200, paged([{ ...order('PAID'), clanId: 7 }])),
    }),
  );
  await signIn(page, rec);
  await go(page, '/subscription?vnp_TxnRef=S7f1c2d3e4b5a6978&vnp_ResponseCode=00');
  const notice = page.locator('.api-subscription-return');
  await expect(notice).toContainText('đơn này thuộc một dòng họ khác của bạn');
  await expect(notice.getByRole('button', { name: 'Mở dòng họ của đơn' })).toBeVisible();
  // The open clan keeps its own plan; its history lists only its own orders.
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toContainText('Miễn phí');
  await expect(page.locator('.subscription-history')).toContainText('Chưa có đơn mua gói');
});

test('a member sees the plan and limits but no usage, purchase or order tools', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  const traffic = await serve(page, rec, reads(false));
  await signIn(page, rec);
  await openPlans(page);
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toContainText('Miễn phí');
  await expect(page.locator('main')).toContainText(
    'Chỉ chủ dòng họ xem được số cây và hồ sơ đã dùng.',
  );
  await expect(page.locator('.api-subscription-usage')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mua gói này' })).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Các gói đang bán' })).toContainText(
    'Chỉ chủ dòng họ mua hoặc gia hạn gói.',
  );
  expect(traffic.calls.some((call) => call.path.endsWith('/subscription/usage'))).toBe(false);
  expect(traffic.writes).toEqual([]);
});
