import { createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  assertOwnedLoopback,
  backendOrigin,
  call,
  apiLogin,
  uiLogin,
  uiLogout,
} from '../support/live-backend';

test.skip(
  process.env.PLAYWRIGHT_SUBSCRIPTION_CANCEL_LIVE !== 'true',
  'Owned H2 seeded from tests/fixtures/subscription-cancel-live.sql; signed test IPN, no VNPay request.',
);
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  viewport: { width: 1280, height: 720 },
  reducedMotion: 'reduce',
});
test.setTimeout(150_000);
const password = 'SubscriptionTest2026!';

test('transfer paid clan, cancel as new owner in UI, retain all prepaid entitlements', async ({
  page,
  request,
  baseURL,
}) => {
  assertOwnedLoopback(baseURL);
  const oldEmail = 'fe-cancel-old@example.test';
  const newEmail = 'fe-cancel-new@example.test';
  const oldOwner = await apiLogin(request, oldEmail, password);
  const newOwner = await apiLogin(request, newEmail, password);
  const suffix = randomUUID().slice(0, 8);
  const name = `Hủy cuối kỳ ${suffix}`;
  const clan = await call<{ id: number }>(
    request,
    '/clans',
    'POST',
    { name, code: `CANCEL-${suffix}` },
    oldOwner.accessToken,
  );
  const invite = await call<{ inviteCode: string }>(
    request,
    '/invitations',
    'POST',
    {
      clanId: clan.id,
      inviterId: oldOwner.user.id,
      inviteeEmail: newEmail,
      inviteeId: newOwner.user.id,
    },
    oldOwner.accessToken,
  );
  await call(
    request,
    `/invitations/code/${invite.inviteCode}/accept`,
    'POST',
    undefined,
    newOwner.accessToken,
    200,
  );
  const plans = await call<{ code: string; version: number }[]>(
    request,
    '/subscriptions',
    'GET',
    undefined,
    oldOwner.accessToken,
  );
  const plan = plans.find((p) => p.code === 'CANCEL_TEST');
  expect(plan).toBeTruthy();
  const create = async () => {
    const response = await request.post(
      `${backendOrigin}/api/v1/clans/${clan.id}/subscription-orders`,
      {
        headers: {
          Authorization: `Bearer ${oldOwner.accessToken}`,
          'Idempotency-Key': randomUUID(),
        },
        data: { planCode: plan!.code, planVersion: plan!.version },
      },
    );
    expect(response.status()).toBe(201);
    return (await response.json()).data as { id: number; orderCode: string; version: number };
  };
  for (const transactionNo of [`${Date.now()}1`, `${Date.now()}2`]) {
    const order = await create();
    const fields = {
      vnp_Amount: '1200000',
      vnp_ResponseCode: '00',
      vnp_TmnCode: 'TESTTMN1',
      vnp_TransactionNo: transactionNo,
      vnp_TransactionStatus: '00',
      vnp_TxnRef: order.orderCode,
    };
    const query = new URLSearchParams(
      Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)),
    ).toString();
    const hash = createHmac('sha512', '0123456789abcdef0123456789abcdef')
      .update(query)
      .digest('hex');
    const ipn = await request.get(
      `${backendOrigin}/api/v1/subscriptions/payments/ipn?${query}&vnp_SecureHash=${hash}`,
    );
    expect((await ipn.json()).RspCode).toBe('00');
  }
  const pending = await create();
  const path = `/clans/${clan.id}/subscription`;
  const before = await call<Record<string, unknown>>(
    request,
    path,
    'GET',
    undefined,
    oldOwner.accessToken,
  );
  await call(
    request,
    `/clans/${clan.id}/transfer-ownership`,
    'POST',
    { newOwnerUserId: newOwner.user.id },
    oldOwner.accessToken,
    200,
  );
  await call(
    request,
    `${path}/cancel`,
    'POST',
    { periodId: before.lastPeriodId },
    oldOwner.accessToken,
    403,
  );
  await uiLogin(page, newEmail, password, name);
  await page.goto('/subscription');
  await expect(page.getByRole('button', { name: 'Hủy đơn', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hủy đơn', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hủy đơn', exact: true })).toHaveCount(0);
  await expect(page.locator('.subscription-history')).toContainText('Đã hủy');
  await page.getByRole('button', { name: 'Hủy gói khi hết hạn', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Hủy gói khi hết hạn?' });
  await expect(dialog).toContainText('mọi kỳ đã thanh toán trước');
  await page.screenshot({ path: 'test-results/subscription-cancel-live-dialog.png' });
  await dialog.getByRole('button', { name: 'Xác nhận hủy cuối kỳ' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã hẹn hủy khi hết hạn' }),
  ).toBeVisible();
  const after = await call<Record<string, unknown>>(
    request,
    path,
    'GET',
    undefined,
    newOwner.accessToken,
  );
  expect(after).toEqual({ ...before, cancellationRequestedAt: expect.any(String) });
  const cancelledOrder = await call<{ state: string }>(
    request,
    `/clans/${clan.id}/subscription-orders/${pending.id}`,
    'GET',
    undefined,
    newOwner.accessToken,
  );
  expect(cancelledOrder.state).toBe('CANCELLED');
  await uiLogout(page);
  await uiLogin(page, oldEmail, password, name);
  await page.goto('/subscription');
  await expect(page.getByRole('region', { name: 'Gói hiện tại' })).toContainText('Đã hẹn hủy');
  await expect(page.getByRole('button', { name: 'Hủy gói khi hết hạn', exact: true })).toHaveCount(
    0,
  );
});
