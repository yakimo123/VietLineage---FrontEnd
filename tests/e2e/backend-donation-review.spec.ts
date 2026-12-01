import { expect, test, type Page, type Request } from '@playwright/test';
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
  type Handler,
} from '../support/stitch-replay';
import { fillDateTime } from '../support/date-time';

/**
 * One donation from pledge to the clan's confirmation (mentor's note, 11/11): the donor sends the
 * transfer receipt, a manager confirms against the bank statement or declines, and the history
 * shows each step. Reads of the fictional demo clan are replayed; every write is answered here.
 * Intercepted contracts only, not live backend evidence.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires isolated API mode, intercepted contracts not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 } });

const storage = 'http://127.0.0.1:19000';
const png = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4ea0000000049454e44ae426082',
  'hex',
);
const pending = {
  id: 41,
  clanId: 3,
  campaignId: 1,
  version: 0,
  origin: 'MVP_RECORDED',
  status: 'PENDING',
  declaredAmount: 500000,
  confirmedAmount: 0,
  refundedAmount: 0,
  reservedRefundAmount: 0,
  allocatedAmount: 0,
  refundState: 'NONE',
  refundDue: false,
  createdAt: '2026-11-10T08:00:00',
  // BE always names the donor's account (DonationFinancialMapper).
  donorId: 21,
  donorName: 'Lê Đình Minh',
  paymentMethod: 'BANK_TRANSFER',
};
const entry = (id: number, kind: string, fields: Record<string, unknown> = {}) => ({
  id,
  kind,
  resultVersion: 0,
  selfReviewed: false,
  amount: null,
  previousAmount: null,
  refundRequestId: null,
  targetCampaignId: null,
  issueState: null,
  parentEntryId: null,
  reason: null,
  recordedAt: '2026-11-10T08:00:00',
  ...fields,
});

/** The demo clan's donation page with one waiting donation, optionally the viewer's own. */
async function openLedger(page: Page, { mine = false, extra = {} as Record<string, Handler> }) {
  const rec = recording('owner');
  const errors = watchConsole(page);
  const storageCalls: Request[] = [];
  await page.route(`${storage}/**`, async (route) => {
    storageCalls.push(route.request());
    await route.fulfill({ status: 200, body: '' });
  });
  const traffic = await serve(page, rec, {
    'GET /clans/3/donations': answer(200, paged([pending])),
    'GET /donations/me': answer(200, paged(mine ? [pending] : [])),
    'GET /donations/41': answer(200, pending),
    'GET /donations/41/history': answer(
      200,
      paged([entry(1, 'CREATE_DONATION', { amount: 500000 })]),
    ),
    'GET /donations/41/transfer-instructions': answer(200, {
      snapshotId: 5,
      bankSource: 'Ngân hàng thử nghiệm',
      accountNumber: '0071000123456',
      holderName: 'QUY HO LE DINH (THU)',
      verificationBasis: 'MANUAL',
    }),
    ...extra,
  });
  await signIn(page, rec);
  await go(page, '/donations');
  return { traffic, errors, storageCalls };
}

const ticket = (id: number) => ({
  ticketId: id,
  url: `${storage}/donation-proofs/41/${id}.png?X-Amz-Signature=fixture`,
  httpMethod: 'PUT',
  expiresAt: '2099-01-01T00:00:00Z',
  requiredHeaders: { 'Content-Type': 'image/png' },
});

test('a manager confirms a waiting donation with the bank statement, and the ledger says so', async ({
  page,
}, testInfo) => {
  const bodies: Record<string, unknown>[] = [];
  const keys: (string | undefined)[] = [];
  let proofKept = false;
  const { traffic, errors, storageCalls } = await openLedger(page, {
    extra: {
      'POST /donations/41/proof-uploads': (route, call) => {
        bodies.push(call.body as Record<string, unknown>);
        return route.fulfill({ status: 201, json: envelope(201, ticket(7)) });
      },
      'POST /donations/41/proof-uploads/7/finalize': (route, call) => {
        proofKept = true;
        bodies.push(call.body as Record<string, unknown>);
        return route.fulfill({
          json: envelope(200, {
            id: 70,
            purpose: 'REVIEW',
            refundRequestId: null,
            mime: 'image/png',
            sizeBytes: png.length,
            recordedAt: '2026-11-10T09:00:00',
          }),
        });
      },
      // Keeping the image moved the donation on; the confirmation names the version it has now.
      'GET /donations/41': (route) =>
        route.fulfill({ json: envelope(200, { ...pending, version: proofKept ? 1 : 0 }) }),
      'POST /donations/41/reviews': (route, call) => {
        bodies.push(call.body as Record<string, unknown>);
        keys.push(route.request().headers()['idempotency-key']);
        return route.fulfill({
          json: envelope(200, {
            donation: { ...pending, version: 2, status: 'SUCCESS', confirmedAmount: 500000 },
            entry: entry(2, 'CONFIRM_RECEIPT', { amount: 500000, resultVersion: 2 }),
          }),
        });
      },
    },
  });
  // The manager's ledger names who made each donation, with the campaign under the name.
  await expect(page.getByRole('columnheader', { name: 'Người đóng góp' })).toBeVisible();
  const first = page.locator('.donation-table tbody tr').first().locator('td').first();
  await expect(first.locator('strong')).toHaveText('Lê Đình Minh');
  await expect(first).toContainText('Quỹ khuyến học họ Lê Đình 2026');
  // At 1280×720 the ledger fits its card, so the review button is not cut off at the edge.
  const overflow = await page
    .locator('.donation-table-scroll')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: /^Chi tiết khoản 500\.000 đ/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Chi tiết khoản đóng góp' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.donation-detail-facts')).toContainText(
    'Quỹ khuyến học họ Lê Đình 2026',
  );
  // A manager sees who made someone else's donation, and no stale "đang hoàn thiện" note.
  await expect(dialog.locator('.donation-detail-facts')).toContainText('Lê Đình Minh');
  await expect(dialog).not.toContainText('đang hoàn thiện');
  await expect(dialog.locator('.donation-detail-facts')).toContainText(
    'Mở mã QR hay bấm chuyển khoản chưa có nghĩa là tiền đã được ghi nhận.',
  );
  await expect(dialog.getByRole('link', { name: /./ }).first()).toHaveAttribute(
    'href',
    '/events/2',
  );
  await expect(dialog.locator('.donation-history')).toContainText('Đăng ký đóng góp');
  // Each missing fact is asked for before anything is sent.
  const submit = dialog.getByRole('button', { name: 'Xác nhận đã nhận tiền' });
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText('Hãy ghi chú đã đối chiếu thế nào.');
  await dialog
    .getByLabel('Ghi chú đối chiếu')
    .fill('Đã đối chiếu sao kê tài khoản quỹ ngày 10/11.');
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Hãy chọn ảnh sao kê hoặc biên nhận ngân hàng.',
  );
  await dialog
    .getByLabel('Ảnh sao kê hoặc biên nhận ngân hàng')
    .setInputFiles({ name: 'sao-ke.png', mimeType: 'image/png', buffer: png });
  await dialog.getByLabel('Số tiền đã nhận').fill('400000');
  await expect(dialog.getByLabel('Số tiền đã nhận')).toHaveValue('400.000');
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Số tiền nhận khác số đã đăng ký cần người đóng góp đồng ý trước',
  );
  await dialog.getByLabel('Số tiền đã nhận').fill('500000');
  await expect(dialog.getByLabel('Số tiền đã nhận')).toHaveValue('500.000');
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('Hãy nhập mã giao dịch trên sao kê');
  await dialog.getByLabel('Mã giao dịch trên sao kê').fill('FT26315123456');
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText('Hãy chọn ngày giờ tiền vào tài khoản.');
  expect(traffic.writes).toEqual([]);
  await fillDateTime(dialog, 'Ngày giờ tiền vào tài khoản', '2026-11-10T08:30');
  await dialog.screenshot({ path: testInfo.outputPath('review-dialog.png') });
  await expectPlainWords(page, 'donation review');
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Đã xác nhận nhận 500.000 đ', { exact: false })).toBeVisible();
  expect(bodies).toEqual([
    { expectedVersion: 0, mime: 'image/png', sizeBytes: png.length, purpose: 'REVIEW' },
    { expectedVersion: 0 },
    {
      expectedVersion: 1,
      decision: 'CONFIRM_RECEIPT',
      amount: 500000,
      proofId: 70,
      bankReference: 'FT26315123456',
      bankOccurredAt: '2026-11-10T08:30:00',
      reason: 'Đã đối chiếu sao kê tài khoản quỹ ngày 10/11.',
    },
  ]);
  expect(keys[0]).toBeTruthy();
  // The image went straight to storage, without the app's sign-in.
  expect(storageCalls.map((call) => call.method())).toEqual(['PUT']);
  expect(storageCalls[0]!.headers()['authorization']).toBeUndefined();
  expect(errors).toEqual([]);
});

test('a manager declines a donation that never arrived, with a reason the donor can read', async ({
  page,
}) => {
  const bodies: Record<string, unknown>[] = [];
  const { traffic, errors } = await openLedger(page, {
    extra: {
      'POST /donations/41/reviews': (route, call) => {
        bodies.push(call.body as Record<string, unknown>);
        return route.fulfill({
          json: envelope(200, {
            donation: { ...pending, version: 1, status: 'FAILED' },
            entry: entry(2, 'REJECT_CLAIM', {
              resultVersion: 1,
              reason: 'Không thấy khoản chuyển.',
            }),
          }),
        });
      },
    },
  });
  await page.getByRole('button', { name: /^Chi tiết khoản 500\.000 đ/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Chi tiết khoản đóng góp' });
  await dialog.getByLabel('Không nhận được tiền').check();
  await expect(dialog.getByLabel('Ảnh sao kê hoặc biên nhận ngân hàng')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Ghi là không nhận được' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Hãy ghi lý do.');
  await dialog.getByLabel('Lý do không ghi nhận').fill('Không thấy khoản chuyển.');
  await dialog.getByRole('button', { name: 'Ghi là không nhận được' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Đã ghi là không nhận được khoản này')).toBeVisible();
  expect(bodies).toEqual([
    { expectedVersion: 0, decision: 'REJECT_CLAIM', reason: 'Không thấy khoản chuyển.' },
  ]);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /donations/41/reviews',
  ]);
  expect(errors).toEqual([]);
});

test('the donor sees where to transfer and sends the receipt; nothing counts until confirmed', async ({
  page,
}) => {
  const bodies: Record<string, unknown>[] = [];
  const { errors, storageCalls } = await openLedger(page, {
    mine: true,
    extra: {
      'POST /donations/41/receipt-uploads': (route, call) => {
        bodies.push(call.body as Record<string, unknown>);
        return route.fulfill({ status: 201, json: envelope(201, ticket(8)) });
      },
      'POST /donations/41/receipt-uploads/8/finalize': (route, call) => {
        bodies.push(call.body as Record<string, unknown>);
        return route.fulfill({
          json: envelope(200, {
            id: 80,
            purpose: 'DONOR_RECEIPT',
            refundRequestId: null,
            mime: 'image/png',
            sizeBytes: png.length,
            recordedAt: '2026-11-10T09:00:00',
          }),
        });
      },
    },
  });
  // The manager's own donation reads "Bạn" where the donor's name goes.
  await expect(
    page.locator('.donation-table tbody tr').first().locator('td').first().locator('strong'),
  ).toHaveText('Bạn');
  await page.getByRole('button', { name: /^Chi tiết khoản 500\.000 đ/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Chi tiết khoản đóng góp' });
  await expect(dialog.locator('.donation-detail-facts')).toContainText('Bạn');
  await expect(dialog.locator('.donation-bank-line')).toContainText('0071 0001 23456');
  // A manager's own donation is marked as reviewed by themselves.
  await expect(dialog.getByText('Đây là khoản của chính bạn')).toBeVisible();
  await dialog.getByRole('button', { name: 'Gửi biên nhận' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Hãy chọn ảnh biên nhận.');
  await dialog
    .getByLabel(/^Ảnh biên nhận chuyển khoản/)
    .setInputFiles({ name: 'bien-nhan.png', mimeType: 'image/png', buffer: png });
  await dialog.getByRole('button', { name: 'Gửi biên nhận' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Đã gửi ảnh biên nhận.', { exact: false })).toBeVisible();
  // The donor's image is always a receipt; it carries no purpose of its own.
  expect(bodies).toEqual([
    { expectedVersion: 0, mime: 'image/png', sizeBytes: png.length },
    { expectedVersion: 0 },
  ]);
  expect(storageCalls).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('while the clan bank is not approved, a confirmation says so plainly and changes nothing', async ({
  page,
}) => {
  const writes: string[] = [];
  const { errors } = await openLedger(page, {
    extra: {
      'POST /donations/41/proof-uploads': (route) => {
        writes.push('proof');
        return route.fulfill({ status: 201, json: envelope(201, ticket(9)) });
      },
      'POST /donations/41/proof-uploads/9/finalize': (route) =>
        route.fulfill({
          json: envelope(200, {
            id: 90,
            purpose: 'REVIEW',
            refundRequestId: null,
            mime: 'image/png',
            sizeBytes: png.length,
            recordedAt: '2026-11-10T09:00:00',
          }),
        }),
      'GET /donations/41': answer(200, pending),
      // The server keeps every bank match closed until a bank source is approved (BE cc80755).
      'POST /donations/41/reviews': (route) => {
        writes.push('review');
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'DONATION_BANK_POLICY_UNAPPROVED'),
        });
      },
    },
  });
  await page.getByRole('button', { name: /^Chi tiết khoản 500\.000 đ/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Chi tiết khoản đóng góp' });
  await dialog
    .getByLabel('Ảnh sao kê hoặc biên nhận ngân hàng')
    .setInputFiles({ name: 'sao-ke.png', mimeType: 'image/png', buffer: png });
  await dialog.getByLabel('Mã giao dịch trên sao kê').fill('FT26315123456');
  await fillDateTime(dialog, 'Ngày giờ tiền vào tài khoản', '2026-11-10T08:30');
  await dialog.getByLabel('Ghi chú đối chiếu').fill('Đã đối chiếu sao kê.');
  await dialog.getByRole('button', { name: 'Xác nhận đã nhận tiền' }).click();
  await expect(dialog.getByText('Xác nhận theo sao kê đang hoàn thiện')).toBeVisible();
  await expect(dialog).toContainText('chưa được phê duyệt');
  await expect(dialog).toContainText('Chưa có thay đổi nào được ghi');
  expect(writes).toEqual(['proof', 'review']);
  await expectPlainWords(page, 'bank not approved');
  expect(errors.filter((line) => !/409/.test(line))).toEqual([]);
});

test('campaign creation stays clickable for missing fields and rejects reversed dates live (N13)', async ({
  page,
}) => {
  const { traffic, errors } = await openLedger(page, {});
  await page.getByRole('button', { name: 'Tạo đợt đóng góp' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Tạo đợt đóng góp' });
  const createBtn = dialog.getByRole('button', { name: 'Tạo bản nháp' });
  await expect(createBtn).toBeEnabled();
  await createBtn.click();
  await expect(dialog.getByRole('alert')).toHaveText('Hãy đặt tên cho đợt đóng góp.');
  await dialog.getByLabel('Tên đợt đóng góp *').fill('Quỹ thử ngày');
  // V6-7: a negative target is refused out loud; a valid one is grouped as it is typed.
  const target = dialog.getByLabel('Mục tiêu (không bắt buộc)');
  await target.fill('-1.000.000');
  await expect(target).toHaveValue('-1.000.000');
  await expect(
    dialog.getByRole('alert').filter({ hasText: 'Mục tiêu phải lớn hơn 0.' }),
  ).toBeVisible();
  await target.fill('50000000');
  await expect(target).toHaveValue('50.000.000');
  await fillDateTime(dialog, 'Bắt đầu nhận', '2026-12-31T08:00');
  await fillDateTime(dialog, 'Kết thúc (không bắt buộc)', '2026-12-01T08:00');
  await expect(
    dialog.getByRole('alert').filter({ hasText: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.' }),
  ).toBeVisible();
  await expect(createBtn).toBeDisabled();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});
