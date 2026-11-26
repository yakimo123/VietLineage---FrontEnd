import { expect, test } from '@playwright/test';
import {
  envelope,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Call,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted API contract; no real payout.',
);
const paid = {
  id: 55,
  clanId: 3,
  campaignId: 1,
  version: 1,
  origin: 'MVP_RECORDED',
  status: 'SUCCESS',
  declaredAmount: 100000,
  confirmedAmount: 100000,
  refundedAmount: 0,
  reservedRefundAmount: 0,
  allocatedAmount: 0,
  refundState: 'NONE',
  refundDue: false,
  createdAt: '2026-10-22T10:20:00',
};
const destination = {
  destinationBankCode: 'MB',
  destinationAccountNumber: '00987654321',
  destinationHolderName: 'TEST RECIPIENT',
};
const requested = {
  id: 7,
  version: 0,
  status: 'REQUESTED',
  requestedAmount: 30000,
  approvedAmount: 0,
  completedAmount: 0,
  releasedAmount: 0,
  outstandingAmount: 0,
  ...destination,
};
const connection = {
  enabled: true,
  environment: 'SANDBOX',
  version: 1,
  state: 'CONNECTED',
  authorizationRequired: false,
  pendingUntil: null,
};
const command = (donation: unknown) => ({
  donation,
  entry: { id: 9, kind: 'REQUEST_REFUND', resultVersion: 2, selfReviewed: false },
});

test('member supplies a private destination, retains leading zeros and requests without confirming a refund', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  let sent = false;
  const writes: Call[] = [];
  await serve(page, rec, {
    'GET /donations/me': (r) => r.fulfill({ json: envelope(200, paged([paid])) }),
    'GET /donations/55': (r) =>
      r.fulfill({ json: envelope(200, { ...paid, version: sent ? 2 : 1 }) }),
    'GET /donations/55/refund-requests': (r) =>
      r.fulfill({ json: envelope(200, paged(sent ? [requested] : [])) }),
    'GET /donations/55/refund-requests/7/sandbox-transfers': (r) =>
      r.fulfill({ json: envelope(200, []) }),
    'POST /donations/55/refund-requests': (r, call) => {
      writes.push(call);
      sent = true;
      return r.fulfill({ json: envelope(200, command({ ...paid, version: 2 })) });
    },
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Yêu cầu hoàn tiền', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Hoàn tiền đóng góp' });
  await dialog.getByLabel('Số tiền muốn hoàn').fill('100001');
  await dialog.getByLabel('Số tài khoản nhận hoàn').fill('00987654321');
  await dialog.getByLabel('Tên chủ tài khoản nhận hoàn').fill('TEST RECIPIENT');
  await dialog.getByLabel('Lý do hoàn tiền').fill('Xin hoàn một phần');
  await dialog.getByRole('button', { name: 'Gửi yêu cầu hoàn tiền', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('vượt');
  expect(writes).toHaveLength(0);
  await dialog.getByLabel('Số tiền muốn hoàn').fill('30000');
  await dialog.getByRole('button', { name: 'Gửi yêu cầu hoàn tiền', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: /^Chờ duyệt/ })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]!.headers['idempotency-key']).toBeTruthy();
  expect(writes[0]!.body).toMatchObject({ ...destination, amount: 30000, expectedVersion: 1 });
  await expect(dialog.getByRole('button', { name: 'Xác nhận hoàn tiền qua SePay' })).toHaveCount(0);
  await expect(dialog.getByRole('heading', { name: /^Đã hoàn/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('refund-member-1280.png') });
});

test('owner approves first, simulates once and waits for the server to confirm the refund', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  let approved = false;
  let submitted = false;
  let completed = false;
  const writes: Call[] = [];
  const currentDonation = () => ({
    ...paid,
    version: completed ? 4 : approved ? 3 : 2,
    refundedAmount: completed ? 30000 : 0,
    reservedRefundAmount: approved && !completed ? 30000 : 0,
    refundState: completed ? 'PARTIAL' : 'NONE',
  });
  const currentRequest = () => ({
    ...requested,
    version: completed ? 2 : approved ? 1 : 0,
    status: completed ? 'COMPLETED' : approved ? 'APPROVED' : 'REQUESTED',
    approvedAmount: approved ? 30000 : 0,
    completedAmount: completed ? 30000 : 0,
    outstandingAmount: approved && !completed ? 30000 : 0,
  });
  const transfer = () => ({
    id: 8,
    refundRequestId: 7,
    status: completed ? 'CONFIRMED' : 'SUBMITTED',
    environment: 'SANDBOX',
    amount: 30000,
    transferCode: 'RF0123456789ABCDEF',
  });
  await serve(page, rec, {
    'GET /donations/me': (r) => r.fulfill({ json: envelope(200, paged([])) }),
    'GET /clans/3/donations': (r) => r.fulfill({ json: envelope(200, paged([currentDonation()])) }),
    'GET /clans/3/bank-hub': (r) => r.fulfill({ json: envelope(200, connection) }),
    'GET /donations/55': (r) => r.fulfill({ json: envelope(200, currentDonation()) }),
    'GET /donations/55/refund-requests': (r) =>
      r.fulfill({ json: envelope(200, paged([currentRequest()])) }),
    'GET /donations/55/refund-requests/7/sandbox-transfers': (r) =>
      r.fulfill({ json: envelope(200, submitted ? [transfer()] : []) }),
    'POST /donations/55/refund-requests/7/review': (r, call) => {
      writes.push(call);
      approved = true;
      return r.fulfill({ json: envelope(200, command(currentDonation())) });
    },
    'POST /donations/55/refund-requests/7/sandbox-transfers': async (r, call) => {
      writes.push(call);
      submitted = true;
      await new Promise((resolve) => setTimeout(resolve, 150));
      await r.fulfill({ json: envelope(200, transfer()) });
    },
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Quản lý hoàn tiền', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Hoàn tiền đóng góp' });
  await expect(dialog.getByText('MB · 00987654321')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Xác nhận hoàn tiền qua SePay' })).toHaveCount(0);
  await dialog.getByLabel('Lý do duyệt hoặc từ chối').fill('Đồng ý hoàn một phần');
  await dialog.getByRole('button', { name: 'Duyệt hoàn tiền', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: /^Chờ hoàn tiền/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Xác nhận hoàn tiền qua SePay' })).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Xác nhận hoàn tiền qua SePay' }).dblclick();
  await expect(dialog.getByText(/Đang chờ đối soát hoàn tiền/)).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /^Đã hoàn đủ/ })).toHaveCount(0);
  expect(writes.filter((c) => c.path.endsWith('sandbox-transfers'))).toHaveLength(1);
  completed = true;
  await dialog.getByRole('button', { name: 'Kiểm tra kết quả' }).click();
  await expect(dialog.getByRole('heading', { name: /^Đã hoàn đủ/ })).toBeVisible();
  await expect(dialog.getByText(/chưa xác nhận đã hoàn tiền/)).toHaveCount(0);
  await expect(dialog.getByText(/30\.000 đ — Đã đối soát hoàn tiền/)).toBeVisible();
  await expect(dialog).not.toContainText(/Sandbox/);
  await expectPlainWords(page, 'refund dialog');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('refund-owner-1280.png') });
});
