import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API contract replay, not live provider evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

test('current owner cancels a prepaid plan, retains its term, and sees a former owners order', async ({
  page,
}) => {
  const rec = recording('owner');
  const problems = watchConsole(page);
  let cancelled = false;
  let fail = true;
  let pending = true;
  const current = () => ({
    clanId: 3,
    planCode: 'SANDBOX_30D',
    startsAt: '2026-11-01T00:00:00Z',
    endsAt: '2026-12-01T00:00:00Z',
    paidThrough: '2026-12-31T00:00:00Z',
    lastPeriodId: 82,
    cancellationRequestedAt: cancelled ? '2026-11-12T00:00:00Z' : null,
    maxTrees: 200,
    maxMembers: 200000,
  });
  const oldOrder = () => ({
    id: 41,
    clanId: 3,
    orderCode: 'SFormerOwner',
    planCode: 'SANDBOX_30D',
    amount: 12000,
    currency: 'VND',
    state: pending ? 'PENDING' : 'CANCELLED',
    version: 1,
    paymentExpiresAt: '2026-11-12T14:00:00Z',
    paymentUrl: null,
  });
  const traffic = await serve(page, rec, {
    'GET /subscriptions': answer(200, []),
    // Restoration-only packages (BE 3423481) are created by the platform admin: none on sale yet.
    'GET /restoration-packages': answer(200, []),
    // The paid period's photo restoration slots (shown beside the plan's limits).
    'GET /clans/3/restoration-usage': answer(200, {
      periodId: 82,
      limit: 3,
      consumed: 1,
      reserved: 0,
      remaining: 2,
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-01T00:00:00Z',
    }),
    'GET /clans/3/subscription': (route) =>
      route.fulfill({ status: 200, json: envelope(200, current()) }),
    'GET /clans/3/subscription/usage': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, {
          subscription: current(),
          treeCount: 2,
          memberCount: 12,
          treesExceeded: false,
          membersExceeded: false,
        }),
      }),
    'GET /clans/3/subscription-orders': (route) =>
      route.fulfill({ status: 200, json: envelope(200, paged([oldOrder()])) }),
    'POST /clans/3/subscription/cancel': (route) => {
      expect(route.request().postDataJSON()).toEqual({ periodId: 82 });
      if (fail)
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'SUBSCRIPTION_VERSION_CONFLICT'),
        });
      cancelled = true;
      pending = false;
      return route.fulfill({ status: 200, json: envelope(200, current()) });
    },
  });
  await signIn(page, rec);
  await go(page, '/subscription');
  const card = page.getByRole('region', { name: 'Gói hiện tại' });
  await expect(page.locator('.subscription-history')).toContainText('SFormerOwner');
  await card.getByRole('button', { name: 'Hủy gói khi hết hạn' }).click();
  const dialog = page.getByRole('dialog', { name: 'Hủy gói khi hết hạn?' });
  await expect(dialog).toContainText('31/12/2026');
  await dialog.getByRole('button', { name: 'Xác nhận hủy cuối kỳ' }).click();
  await expect(dialog).toBeVisible();
  await expect(card).not.toContainText('Đã hẹn hủy');
  fail = false;
  await dialog.getByRole('button', { name: 'Xác nhận hủy cuối kỳ' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(card).toContainText('Đã hẹn hủy khi hết hạn');
  await expect(card).toContainText('31/12/2026');
  await expect(page.locator('.api-subscription-usage')).toContainText('2/ 200 cây');
  await expect(page.locator('.subscription-history')).toContainText('Đã hủy');
  await expectPlainWords(page, 'subscription cancellation');
  await page.screenshot({ path: 'test-results/subscription-cancel-1280.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(traffic.misses).toEqual([]);
  expect(problems).toEqual([]);
});

test('member cannot cancel a paid plan', async ({ page }) => {
  const rec = recording('member');
  const traffic = await serve(page, rec, {
    'GET /subscriptions': answer(200, []),
    // Restoration-only packages (BE 3423481) are created by the platform admin: none on sale yet.
    'GET /restoration-packages': answer(200, []),
    'GET /clans/3/subscription': answer(200, {
      clanId: 3,
      planCode: 'PAID',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-01T00:00:00Z',
      paidThrough: '2026-12-01T00:00:00Z',
      lastPeriodId: 82,
      cancellationRequestedAt: null,
      maxTrees: 200,
      maxMembers: 200000,
    }),
    'GET /clans/3/subscription-orders': answer(200, paged([])),
  });
  await signIn(page, rec);
  await go(page, '/subscription');
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toContainText('Gói trả phí');
  await expect(page.getByRole('button', { name: 'Hủy gói khi hết hạn' })).toHaveCount(0);
  expect(traffic.writes).toEqual([]);
});

test('new owner sees payment confirmation for an order absent from personal history', async ({
  page,
}) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /subscriptions': answer(200, []),
    // Restoration-only packages (BE 3423481) are created by the platform admin: none on sale yet.
    'GET /restoration-packages': answer(200, []),
    'GET /clans/3/subscription': answer(200, {
      clanId: 3,
      planCode: 'PAID',
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: '2026-12-01T00:00:00Z',
      maxTrees: 200,
      maxMembers: 200000,
    }),
    'GET /clans/3/subscription/usage': answer(403, null, 'ACCESS_DENIED'),
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /clans/3/subscription-orders': answer(
      200,
      paged([
        {
          id: 41,
          clanId: 3,
          orderCode: 'SPreviousOwner',
          planCode: 'PAID',
          amount: 12000,
          currency: 'VND',
          state: 'PAID',
          version: 2,
          paymentExpiresAt: '2026-11-12T14:00:00Z',
          paymentUrl: null,
        },
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/subscription?vnp_TxnRef=SPreviousOwner&vnp_ResponseCode=00');
  await expect(page.locator('.api-subscription-return')).toContainText(
    'VietLineage đã nhận thanh toán',
  );
  await expect(page.locator('.subscription-history')).toContainText('Đã thanh toán');
});
