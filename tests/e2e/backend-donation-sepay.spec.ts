import { expect, test, type Route } from '@playwright/test';
import {
  answer,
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
  'API-mode browser contracts with intercepted responses; no real SePay transaction.',
);
const donation = {
  id: 55,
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
  createdAt: '2026-10-22T10:20:00',
};
const status = {
  enabled: true,
  environment: 'SANDBOX',
  version: 0,
  state: 'DISCONNECTED',
  authorizationRequired: true,
  pendingUntil: null,
};
const account = {
  id: 7,
  version: 0,
  fundAccountId: 1,
  bankCode: 'VCB',
  maskedAccountNumber: '****1234',
  holderName: 'DONG HO THU',
  state: 'ACTIVE',
  authorizedByCurrentOwner: true,
  verifiedAt: '2026-10-22T04:00:00Z',
};
function bank(expiresAt: string) {
  return {
    snapshotId: 1,
    bankSource: 'VCB',
    accountNumber: 'VA123ABC',
    holderName: 'DONG HO THU',
    verificationBasis: 'SEPAY_LINKED_ACCOUNT',
    paymentCode: 'VL0123456789ABCDEF',
    transferContent: 'SEVQR VL0123456789ABCDEF',
    amount: 500000,
    qrUrl:
      'https://vietqr.app/img?acc=VA123ABC&bank=VCB&amount=500000&des=SEVQR%20VL0123456789ABCDEF',
    expiresAt,
  };
}
const expiry = (time: string) =>
  new Date(Date.parse(time) + (7 * 60 + 15) * 60_000).toISOString().slice(0, 19);
const qr = (route: Route) =>
  route.fulfill({
    status: 200,
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="white"/><text x="25" y="100">QR contract fixture</text></svg>',
  });

for (const mode of ['already-confirmed', 'receipt-arrives'] as const) {
  test(`donation details refresh the server receipt instead of keeping the ledger snapshot (${mode})`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const rec = recording('member');
    let received = mode === 'already-confirmed';
    let detailReads = 0;
    let ledgerReads = 0;
    const current = () => ({
      ...donation,
      version: received ? 1 : 0,
      status: received ? 'SUCCESS' : 'PENDING',
      confirmedAmount: received ? 500000 : 0,
    });
    const traffic = await serve(page, rec, {
      'GET /donations/me': (route) => {
        ledgerReads++;
        return route.fulfill({
          json: envelope(200, paged([ledgerReads === 1 ? donation : current()])),
        });
      },
      'GET /donations/55': (route) => {
        detailReads++;
        return route.fulfill({ json: envelope(200, current()) });
      },
      'GET /donations/55/transfer-instructions': answer(200, bank(expiry(rec.meta.recordedAt))),
      'GET /donations/55/history': (route) =>
        route.fulfill({
          json: envelope(
            200,
            paged([
              {
                id: 1,
                kind: 'CREATE_DONATION',
                resultVersion: 0,
                selfReviewed: false,
                amount: 500000,
                recordedAt: donation.createdAt,
              },
              ...(received
                ? [
                    {
                      id: 2,
                      kind: 'SEPAY_RECEIPT',
                      resultVersion: 1,
                      selfReviewed: false,
                      amount: 500000,
                      recordedAt: donation.createdAt,
                    },
                  ]
                : []),
            ]),
          ),
        }),
    });
    await signIn(page, rec);
    await go(page, '/donations');
    await page.getByRole('button', { name: /^Chi tiết khoản 500\.000 đ/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Chi tiết khoản đóng góp' });
    if (!received) {
      await expect(dialog.locator('.donation-detail-facts')).toContainText('Chờ đối chiếu');
      await expect(
        dialog.getByRole('button', { name: 'Xem mã chuyển khoản', exact: true }),
      ).toBeVisible();
      await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
      received = true;
    }
    await expect(dialog.locator('.donation-detail-facts')).toContainText('Đã xác nhận', {
      timeout: 8000,
    });
    await expect(
      dialog.getByText('Hệ thống tự động xác nhận đã nhận tiền', { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByText('Quản trị viên đã đối chiếu sao kê', { exact: false }),
    ).toHaveCount(0);
    await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
    expect(detailReads).toBeGreaterThan(0);
    expect(traffic.writes).toEqual([]);
    await dialog.screenshot({ path: testInfo.outputPath(`donation-detail-${mode}-1280.png`) });
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(page.locator('.donation-table tbody tr').first()).toContainText('Đã xác nhận');
  });
}

test('donation details remove stale financial fields when a polling read loses permission', async ({
  page,
}) => {
  const rec = recording('member');
  let denied = false;
  let reads = 0;
  await serve(page, rec, {
    'GET /donations/me': answer(200, paged([donation])),
    'GET /donations/55': (route) => {
      reads++;
      return route.fulfill({
        status: denied ? 403 : 200,
        json: denied ? envelope(403, null, 'ACCESS_DENIED') : envelope(200, donation),
      });
    },
    'GET /donations/55/transfer-instructions': answer(200, bank(expiry(rec.meta.recordedAt))),
    'GET /donations/55/history': answer(200, paged([])),
  });
  await signIn(page, rec);
  await go(page, '/donations');
  const open = page.getByRole('button', { name: /^Chi tiết khoản 500\.000 đ/ });
  await expect(open).toBeVisible();
  // A member's own list has no donor column: every row is theirs.
  await expect(page.getByRole('columnheader', { name: 'Người đóng góp' })).toHaveCount(0);
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Chi tiết khoản đóng góp' });
  await expect(dialog.locator('.donation-detail-facts')).toBeVisible();
  denied = true;
  await expect(dialog.locator('.donation-detail-facts')).toHaveCount(0, { timeout: 8000 });
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.locator('.donation-bank-line')).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: 'Xem mã chuyển khoản', exact: true }),
  ).toHaveCount(0);
  const stopped = reads;
  await page.waitForTimeout(4500);
  expect(reads).toBe(stopped);
});

test('create once, retry instructions independently, show exact QR content and wait for confirmed receipt', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  let created = false;
  let received = false;
  let reads = 0;
  const writes: Call[] = [];
  const traffic = await serve(page, rec, {
    'POST /clans/3/donation-campaigns/1/donations': async (route, call) => {
      created = true;
      writes.push(call);
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          donation,
          entry: { id: 9, kind: 'CREATE_DONATION', resultVersion: 0, selfReviewed: false },
        }),
      });
    },
    'GET /donations/me': (route) =>
      route.fulfill({ status: 200, json: envelope(200, paged(created ? [donation] : [])) }),
    'GET /donations/55': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, {
          ...donation,
          status: received ? 'SUCCESS' : 'PENDING',
          confirmedAmount: received ? 500000 : 0,
        }),
      }),
    'GET /donations/55/transfer-instructions': (route) => {
      reads += 1;
      return route.fulfill({
        status: reads === 1 ? 503 : 200,
        json:
          reads === 1
            ? envelope(503, null, 'DONATION_SEPAY_UNAVAILABLE')
            : envelope(200, bank(expiry(rec.meta.recordedAt))),
      });
    },
  });
  await page.route('https://vietqr.app/**', qr);
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  await page.getByLabel('Số tiền dự định đóng góp').fill('500000');
  await page.locator('dialog').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Chuyển khoản đóng góp' });
  await expect(dialog.getByText(/chưa sẵn sàng/i)).toBeVisible();
  await dialog.getByRole('button', { name: 'Kiểm tra trạng thái giao dịch', exact: true }).click();
  await expect(dialog.getByAltText('QR chuyển khoản đóng góp')).toBeVisible();
  await expect(dialog.getByText('SEVQR VL0123456789ABCDEF', { exact: true })).toBeVisible();
  await expect(dialog.getByText('VA123ABC', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]!.headers['idempotency-key']).toBeTruthy();
  expect(writes[0]!.body).toMatchObject({
    amount: 500000,
    currency: 'VND',
    expectedCampaignVersion: 2,
    expectedFundAccountVersion: 0,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('sepay-payment-1280.png') });
  received = true;
  await expect(dialog.getByRole('heading', { name: 'Đã xác nhận' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(dialog.getByAltText('QR chuyển khoản đóng góp')).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('resume a pending donation, hide expired instructions and stop automatic reads', async ({
  page,
}) => {
  const rec = recording('member');
  const until = expiry(rec.meta.recordedAt);
  let details = 0;
  const traffic = await serve(page, rec, {
    'GET /donations/me': answer(200, paged([donation])),
    'GET /donations/55': (route) => {
      details++;
      return route.fulfill({ status: 200, json: envelope(200, donation) });
    },
    'GET /donations/55/transfer-instructions': answer(200, bank(until)),
  });
  await page.route('https://vietqr.app/**', qr);
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Xem mã chuyển khoản' }).click();
  await expect(page.getByAltText('QR chuyển khoản đóng góp')).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.parse(`${until}+07:00`) + 1000));
  await expect(page.getByText(/Mã chuyển khoản đã hết hạn/)).toBeVisible();
  await expect(page.getByAltText('QR chuyển khoản đóng góp')).toHaveCount(0);
  // Wait beyond one polling interval to prove the deadline stops the network loop.
  const before = details;
  await page.waitForTimeout(4500);
  expect(details).toBe(before);
  expect(traffic.writes).toEqual([]);
  await page
    .getByRole('dialog', { name: 'Chuyển khoản đóng góp' })
    .getByRole('button', { name: 'Đóng', exact: true })
    .click();
});

test('owner creates a hosted link, refreshes verified accounts, and unlinks with the newest version', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  let linked = false;
  let suspended = false;
  let version = 0;
  const commands: Call[] = [];
  await serve(page, rec, {
    'GET /clans/3/bank-hub': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, {
          ...status,
          version,
          state: linked ? 'CONNECTED' : 'DISCONNECTED',
          authorizationRequired: !linked,
        }),
      }),
    'GET /clans/3/bank-hub/accounts': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged(
            linked
              ? [
                  {
                    ...account,
                    state: suspended ? 'SUSPENDED' : 'ACTIVE',
                    authorizedByCurrentOwner: !suspended,
                  },
                ]
              : [],
          ),
        ),
      }),
    'GET /clans/3/donation-bank-transactions': answer(200, paged([])),
    'POST /clans/3/bank-hub/link-tokens': (route, call) => {
      commands.push(call);
      if ((call.body as { purpose: string }).purpose === 'UNLINK_BANK_ACCOUNT') suspended = true;
      version++;
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          connectionVersion: version,
          purpose: (call.body as { purpose: string }).purpose,
          hostedLinkUrl: 'https://bankhub-sandbox.sepay.vn/link?capability=contract-only',
          expiresAt: new Date(Date.parse(rec.meta.recordedAt) + 10 * 60_000).toISOString(),
        }),
      });
    },
  });
  await page.route('https://bankhub-sandbox.sepay.vn/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: "<h1>SePay Sandbox contract fixture</h1><button onclick=\"parent.postMessage({event:'FINISHED_BANK_ACCOUNT_LINK'},'*')\">Hoàn tất mô phỏng</button>",
    }),
  );
  await signIn(page, rec);
  await go(page, '/donations');
  // Campaigns lead Tab 1; bank setup & reconciliation live together on the Banking tab (V5).
  await expect(page.getByRole('heading', { name: 'Những điều cùng vun đắp' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo đợt đóng góp', exact: true })).toHaveClass(
    /button-primary/,
  );
  await page.getByRole('tab', { name: /Ngân hàng & Đối soát/ }).click();
  await expect(page.locator('main')).not.toContainText('môi trường thử nghiệm');
  // One bold button on the page: creating a campaign; linking a bank account stays secondary.
  await expect(page.getByRole('button', { name: 'Liên kết ngân hàng', exact: true })).toHaveClass(
    /button-secondary/,
  );
  await page.getByRole('button', { name: 'Liên kết ngân hàng', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Liên kết ngân hàng qua SePay' });
  await expect(modal).toBeVisible();
  await expect(modal.locator('iframe')).toHaveAttribute(
    'src',
    'https://bankhub-sandbox.sepay.vn/link?capability=contract-only',
  );
  const hosted = page.getByRole('link', { name: 'Mở trang liên kết SePay' });
  await expect(hosted).toHaveAttribute(
    'href',
    'https://bankhub-sandbox.sepay.vn/link?capability=contract-only',
  );
  await expect(hosted).toHaveAttribute('rel', 'noopener noreferrer');
  expect(commands[0]!.body).toEqual({ expectedVersion: 0, purpose: 'LINK_BANK_ACCOUNT' });
  await page.evaluate(() => window.postMessage({ event: 'FINISHED_BANK_ACCOUNT_LINK' }, '*'));
  await expect(modal.getByText(/SePay đã hoàn tất thao tác/)).toHaveCount(0);
  await page
    .frameLocator('iframe[title="SePay Bank Hub"]')
    .getByRole('button', { name: 'Hoàn tất mô phỏng' })
    .click();
  await expect(modal.getByText(/Đang chờ hệ thống xác minh/)).toBeVisible();
  await expect(modal).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('sepay-hosted-iframe-1280.png') });
  await modal.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(page.getByText('Chưa có tài khoản ngân hàng đã liên kết.')).toBeVisible();
  linked = true;
  await page.getByRole('button', { name: 'Kiểm tra kết nối' }).click();
  await expect(page.getByText('VCB · ****1234', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('sepay-owner-1280.png') });
  await page.getByRole('button', { name: 'Ngắt liên kết', exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp tục qua SePay' }).click();
  await expect.poll(() => commands.length).toBe(2);
  expect(commands[1]!.body).toEqual({
    expectedVersion: 1,
    purpose: 'UNLINK_BANK_ACCOUNT',
    accountId: 7,
  });
  await modal.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.getByRole('button', { name: 'Cấp quyền lại', exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp tục qua SePay' }).click();
  await expect.poll(() => commands.length).toBe(3);
  expect(commands[2]!.body).toEqual({
    expectedVersion: 2,
    purpose: 'REACTIVATE_BANK_ACCOUNT',
    accountId: 7,
  });
});

test('bank transactions read like a banking app: money in green with the sender, money out red', async ({
  page,
}, testInfo) => {
  const rec = recording('owner');
  const base = {
    version: 1,
    reason: null,
    bankAccountXid: 'contract-bank',
    content: null,
    reviewReason: null,
    processedAt: '2026-11-17T10:06:00',
  };
  const paid = {
    ...donation,
    id: 61,
    status: 'SUCCESS',
    declaredAmount: 150000,
    donorName: 'Trần Văn Bình',
  };
  const refunded = {
    ...donation,
    id: 62,
    status: 'REFUNDED',
    declaredAmount: 100000,
    donorName: 'Lê Thị Hoa',
  };
  await serve(page, rec, {
    'GET /clans/3/bank-hub': answer(200, {
      ...status,
      state: 'CONNECTED',
      authorizationRequired: false,
    }),
    'GET /clans/3/bank-hub/accounts': answer(200, paged([account])),
    'GET /clans/3/donations': answer(200, paged([paid, refunded, donation])),
    'GET /clans/3/donation-bank-transactions': answer(
      200,
      paged([
        {
          ...base,
          id: 21,
          status: 'CONFIRMED',
          // An internal code the panel has no words for: a recorded transfer needs no warning.
          reason: 'AUTO_MATCHED',
          transactionId: 'tx-21',
          direction: 'credit',
          amount: 150000,
          content: 'VL3TO2UXRXRTEZG5IC',
          bankOccurredAt: '2026-11-17T10:05:00',
          donationId: 61,
        },
        {
          ...base,
          id: 22,
          status: 'CONFIRMED',
          transactionId: 'tx-22',
          direction: 'debit',
          amount: 100000,
          content: 'HOAN TIEN VLFFP3',
          bankOccurredAt: '2026-11-17T09:56:00',
          donationId: 62,
        },
        {
          ...base,
          id: 23,
          version: 2,
          status: 'REVIEW_REQUIRED',
          reason: 'MISSING_PAYMENT_CODE',
          transactionId: 'tx-23',
          direction: 'credit',
          amount: 100000,
          bankOccurredAt: '2026-11-17T09:35:00',
          donationId: null,
          processedAt: null,
        },
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('tab', { name: /Ngân hàng & Đối soát/ }).click();
  const rows = page.locator('.sepay-transaction');
  await expect(rows).toHaveCount(3);

  const moneyIn = rows.nth(0);
  await expect(moneyIn).toHaveClass(/is-credit/);
  await expect(moneyIn).toContainText('Trần Văn Bình');
  await expect(moneyIn.locator('.sepay-transaction-amount')).toHaveText('+150.000 đ');
  await expect(moneyIn).toContainText('Tiền vào');
  await expect(moneyIn).toContainText('Nội dung: VL3TO2UXRXRTEZG5IC');
  await expect(moneyIn).not.toContainText('Cần kiểm tra chi tiết');

  const moneyOut = rows.nth(1);
  await expect(moneyOut).toHaveClass(/is-debit/);
  await expect(moneyOut).toContainText('Hoàn cho Lê Thị Hoa');
  await expect(moneyOut.locator('.sepay-transaction-amount')).toHaveText('−100.000 đ');
  await expect(moneyOut).toContainText('Tiền ra');

  const unknown = rows.nth(2);
  await expect(unknown).toContainText('Chưa rõ người gửi');
  await expect(unknown).toContainText('Không có nội dung chuyển khoản');
  await expect(unknown).toContainText('Chưa tìm thấy mã đóng góp');
  await expect(unknown.getByRole('button', { name: 'Đối chiếu giao dịch' })).toBeVisible();

  // Green in, red out — by colour and by sign, so the colour is never the only clue.
  const colour = (row: typeof moneyIn) =>
    row.locator('.sepay-transaction-amount').evaluate((node) => getComputedStyle(node).color);
  const rgb = (value: string) =>
    value.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [inR, inG] = rgb(await colour(moneyIn));
  const [outR, outG] = rgb(await colour(moneyOut));
  expect(inG).toBeGreaterThan(inR);
  expect(outR).toBeGreaterThan(outG);
  await expectPlainWords(page, 'bank transactions');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await rows.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('bank-transactions.png') });
});

test('owner handles a review conflict by reloading and selecting again, never blindly replaying', async ({
  page,
}) => {
  const rec = recording('owner');
  let version = 2;
  const reviews: Call[] = [];
  const transaction = {
    id: 8,
    version: 2,
    status: 'REVIEW_REQUIRED',
    reason: 'AMOUNT_MISMATCH',
    transactionId: 'contract-8',
    bankAccountXid: 'contract-bank',
    direction: 'credit',
    amount: 500000,
    content: 'Khoan chuyen can kiem tra',
    bankOccurredAt: '2026-10-22T10:30:00',
    donationId: null,
    reviewReason: null,
    processedAt: null,
  };
  await serve(page, rec, {
    'GET /clans/3/bank-hub': answer(200, {
      ...status,
      state: 'CONNECTED',
      authorizationRequired: false,
    }),
    'GET /clans/3/bank-hub/accounts': answer(200, paged([account])),
    'GET /clans/3/donations': answer(200, paged([donation])),
    'GET /clans/3/donation-bank-transactions': (route) =>
      route.fulfill({ status: 200, json: envelope(200, paged([{ ...transaction, version }])) }),
    'POST /clans/3/donation-bank-transactions/8/review': (route, call) => {
      reviews.push(call);
      version++;
      return route.fulfill({
        status: reviews.length === 1 ? 409 : 200,
        json:
          reviews.length === 1
            ? envelope(409, null, 'DONATION_VERSION_CONFLICT')
            : envelope(200, { ...transaction, version, status: 'IGNORED' }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('tab', { name: /Ngân hàng & Đối soát/ }).click();
  await page.getByRole('button', { name: 'Đối chiếu giao dịch', exact: true }).click();
  await page.getByLabel('Cách xử lý').selectOption('IGNORE');
  await page.getByLabel('Lý do đối chiếu').fill('Không phải khoản đóng góp của dòng họ');
  await page.getByRole('button', { name: 'Xác nhận đối chiếu' }).click();
  await expect(page.getByText(/Chưa xác nhận được kết quả/)).toBeVisible();
  expect(reviews).toHaveLength(1);
  await expect(page.getByLabel('Cách xử lý')).toHaveCount(0);
  await page.getByRole('button', { name: 'Đối chiếu giao dịch', exact: true }).click();
  await page.getByLabel('Cách xử lý').selectOption('IGNORE');
  await page.getByLabel('Lý do đối chiếu').fill('Đã kiểm tra lại, không phải khoản đóng góp');
  await page.getByRole('button', { name: 'Xác nhận đối chiếu' }).click();
  await expect(page.getByText(/Đã bỏ qua giao dịch trong hàng đối chiếu/)).toBeVisible();
  expect(reviews).toHaveLength(2);
  expect(reviews[1]!.body).toMatchObject({ expectedVersion: 3, decision: 'IGNORE' });
});

test('member has no bank management surface; a rejected intent never renders bank data', async ({
  page,
}) => {
  const rec = recording('member');
  const traffic = await serve(page, rec, {
    'POST /clans/3/donation-campaigns/1/donations': answer(
      409,
      null,
      'DONATION_BANK_LINK_REQUIRED',
    ),
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await expect(
    page.getByRole('heading', { name: 'Ngân hàng nhận đóng góp', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  await page.getByLabel('Số tiền dự định đóng góp').fill('500000');
  await page.locator('dialog').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  await expect(page.locator('dialog').getByText(/Quản trị viên cần liên kết/)).toBeVisible();
  await expect(page.getByAltText('QR chuyển khoản đóng góp')).toHaveCount(0);
  expect(
    traffic.calls.some(
      (call) => call.path.includes('bank-hub') || call.path.includes('transfer-instructions'),
    ),
  ).toBe(false);
});

test('owner matches the selected pending donation with the event version and a reason', async ({
  page,
}) => {
  const rec = recording('owner');
  let confirmed = false;
  const reviews: Call[] = [];
  const transaction = {
    id: 8,
    version: 2,
    status: 'REVIEW_REQUIRED',
    reason: 'MISSING_PAYMENT_CODE',
    transactionId: 'contract-8',
    bankAccountXid: 'contract-bank',
    direction: 'credit',
    amount: 500000,
    content: 'Dong gop can doi chieu',
    bankOccurredAt: '2026-10-22T10:30:00',
    donationId: null,
    reviewReason: null,
    processedAt: null,
  };
  await serve(page, rec, {
    'GET /clans/3/bank-hub': answer(200, {
      ...status,
      state: 'CONNECTED',
      authorizationRequired: false,
    }),
    'GET /clans/3/bank-hub/accounts': answer(200, paged([account])),
    'GET /clans/3/donations': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged([
            {
              ...donation,
              status: confirmed ? 'SUCCESS' : 'PENDING',
              confirmedAmount: confirmed ? 500000 : 0,
            },
          ]),
        ),
      }),
    'GET /clans/3/donation-bank-transactions': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged([{ ...transaction, status: confirmed ? 'CONFIRMED' : 'REVIEW_REQUIRED' }]),
        ),
      }),
    'POST /clans/3/donation-bank-transactions/8/review': (route, call) => {
      reviews.push(call);
      confirmed = true;
      return route.fulfill({
        status: 200,
        json: envelope(200, { ...transaction, version: 3, donationId: 55, status: 'CONFIRMED' }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('tab', { name: /Ngân hàng & Đối soát/ }).click();
  await page.getByRole('button', { name: 'Đối chiếu giao dịch', exact: true }).click();
  await page.getByRole('combobox', { name: /^Khoản đóng góp/ }).selectOption('55');
  await page.getByLabel('Lý do đối chiếu').fill('Đã kiểm tra người chuyển và khoản đăng ký');
  await page.getByRole('button', { name: 'Xác nhận đối chiếu' }).click();
  await expect(
    page.getByText('Đã ghi nhận giao dịch cho khoản đóng góp đã chọn.', { exact: true }),
  ).toBeVisible();
  expect(reviews).toHaveLength(1);
  expect(reviews[0]!.body).toEqual({
    expectedVersion: 2,
    decision: 'MATCH',
    donationId: 55,
    reason: 'Đã kiểm tra người chuyển và khoản đăng ký',
  });
  await expect(page.getByRole('button', { name: 'Đối chiếu giao dịch', exact: true })).toHaveCount(
    0,
  );
});

test('permission loss removes stale QR and stops payment polling', async ({ page }) => {
  const rec = recording('member');
  let denied = false;
  let details = 0;
  await serve(page, rec, {
    'GET /donations/me': answer(200, paged([donation])),
    'GET /donations/55': (route) => {
      details++;
      return route.fulfill({
        status: denied ? 403 : 200,
        json: denied ? envelope(403, null, 'ACCESS_DENIED') : envelope(200, donation),
      });
    },
    'GET /donations/55/transfer-instructions': answer(200, bank(expiry(rec.meta.recordedAt))),
  });
  await page.route('https://vietqr.app/**', qr);
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Xem mã chuyển khoản' }).click();
  await expect(page.getByAltText('QR chuyển khoản đóng góp')).toBeVisible();
  denied = true;
  await expect(
    page.locator('dialog').getByText('Bạn chưa có quyền xem khoản đóng góp', { exact: true }),
  ).toBeVisible({ timeout: 10_000 });
  await expect(page.getByAltText('QR chuyển khoản đóng góp')).toHaveCount(0);
  await expect(page.locator('dialog').getByText('VA123ABC', { exact: true })).toHaveCount(0);
  const before = details;
  await page.waitForTimeout(4500);
  expect(details).toBe(before);
});

test('a previously unavailable pledge can be retried after the owner enables bank intake', async ({
  page,
}) => {
  const rec = recording('member');
  let ready = false;
  let attempts = 0;
  await serve(page, rec, {
    'POST /clans/3/donation-campaigns/1/donations': (route) => {
      attempts++;
      return route.fulfill({
        status: ready ? 200 : 409,
        json: ready
          ? envelope(200, {
              donation,
              entry: { id: 9, kind: 'CREATE_DONATION', resultVersion: 0, selfReviewed: false },
            })
          : envelope(409, null, 'DONATION_BANK_POLICY_UNAPPROVED'),
      });
    },
    'GET /donations/55': answer(200, donation),
    'GET /donations/55/transfer-instructions': answer(200, bank(expiry(rec.meta.recordedAt))),
  });
  await page.route('https://vietqr.app/**', qr);
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  await page.getByLabel('Số tiền dự định đóng góp').fill('500000');
  await page.locator('dialog').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  await expect(page.getByText('Chưa mở đăng ký đóng góp trực tuyến')).toBeVisible();
  ready = true;
  const retry = page.getByRole('button', { name: 'Thử đăng ký lại', exact: true });
  await expect(retry).toBeVisible();
  await retry.click();
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  await expect(page.getByAltText('QR chuyển khoản đóng góp')).toBeVisible();
  expect(attempts).toBe(2);
});

for (const serverExpired of [true, false]) {
  test(`a pending link lost after reload explains the wait and checks expiry with BE (${serverExpired})`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const rec = recording('owner');
    const deadline = Date.parse(rec.meta.recordedAt) + 30 * 60_000;
    let afterDeadline = false;
    let reads = 0;
    const traffic = await serve(page, rec, {
      'GET /clans/3/bank-hub': (route) => {
        reads++;
        const pending = !afterDeadline || !serverExpired;
        return route.fulfill({
          status: 200,
          json: envelope(200, {
            ...status,
            state: pending ? 'PENDING' : 'REAUTHORIZATION_REQUIRED',
            pendingUntil: pending ? new Date(deadline).toISOString() : null,
            version: 4,
          }),
        });
      },
      'GET /clans/3/bank-hub/accounts': answer(200, paged([])),
      'GET /clans/3/donation-bank-transactions': answer(200, paged([])),
    });
    await signIn(page, rec);
    await go(page, '/donations');
    await page.getByRole('tab', { name: /Ngân hàng & Đối soát/ }).click();
    const link = page.getByRole('button', { name: 'Liên kết ngân hàng', exact: true });
    await expect(link).toBeDisabled();
    await expect(page.getByText(/Phiên liên kết trước vẫn đang chờ/)).toBeVisible();
    await expect(page.getByText(/Bạn đã rời trang hoặc tải lại/)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('sepay-pending-recovery-1280.png') });
    // Normal polling ended earlier; expiry must still cause a final BE read.
    await page.clock.setFixedTime(new Date(deadline - 1000));
    await page.waitForTimeout(1200);
    const before = reads;
    afterDeadline = true;
    await page.clock.setFixedTime(new Date(deadline + 1000));
    await expect.poll(() => reads, { timeout: 4000 }).toBeGreaterThan(before);
    if (serverExpired) await expect(link).toBeEnabled();
    else await expect(link).toBeDisabled();
    expect(traffic.writes).toEqual([]);
  });
}

test('sandbox sender submits once and waits for the normal receipt; keeps its submitted state', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  let created = false;
  let received = false;
  let attempt: object | null = null;
  const simulations: Call[] = [];
  const writes: Call[] = [];
  const traffic = await serve(page, rec, {
    'POST /clans/3/donation-campaigns/1/donations': async (route, call) => {
      created = true;
      writes.push(call);
      await route.fulfill({
        status: 200,
        json: envelope(200, {
          donation,
          entry: { id: 9, kind: 'CREATE_DONATION', resultVersion: 0, selfReviewed: false },
        }),
      });
    },
    'GET /donations/me': (route) =>
      route.fulfill({ status: 200, json: envelope(200, paged(created ? [donation] : [])) }),
    'GET /donations/55': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, {
          ...donation,
          status: received ? 'SUCCESS' : 'PENDING',
          confirmedAmount: received ? 500000 : 0,
        }),
      }),
    'GET /donations/55/transfer-instructions': answer(200, bank(expiry(rec.meta.recordedAt))),
    'GET /donations/55/sandbox-payments': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, { enabled: true, environment: 'SANDBOX', attempt }),
      }),
    'POST /donations/55/sandbox-payments': async (route, call) => {
      simulations.push(call);
      attempt = {
        id: 8,
        status: 'SUBMITTED',
        senderAccountNumber: null,
        amount: 500000,
        issuedAt: '2026-11-16T15:00:00',
      };
      await route.fulfill({ status: 200, json: envelope(200, attempt) });
    },
  });
  await page.route('https://vietqr.app/**', qr);
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  await page.getByLabel('Số tiền dự định đóng góp').fill('500000');
  await page.locator('dialog').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Gửi đăng ký', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Chuyển khoản đóng góp' });
  await expect(dialog.getByAltText('QR chuyển khoản đóng góp')).toBeVisible();
  await expect(dialog.getByText('SEVQR VL0123456789ABCDEF', { exact: true })).toBeVisible();
  await expect(dialog.getByText('VA123ABC', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]!.headers['idempotency-key']).toBeTruthy();
  expect(writes[0]!.body).toMatchObject({
    amount: 500000,
    currency: 'VND',
    expectedCampaignVersion: 2,
    expectedFundAccountVersion: 0,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(dialog.getByLabel('Số tài khoản người chuyển', { exact: true })).toHaveCount(0);
  await expect(dialog.getByText('Không trừ tiền thật', { exact: false })).toHaveCount(0);
  await expect(dialog.getByRole('heading', { name: 'Thanh toán', exact: true })).toBeVisible();
  await expect(dialog.getByText('Tạo giao dịch qua SePay Sandbox.', { exact: true })).toBeVisible();
  await expect(dialog.locator('.sandbox-payment-summary')).toContainText('Số tiền');
  await expect(dialog.locator('.sandbox-payment-summary')).toContainText('Mã giao dịch');
  await expect(dialog.locator('.sandbox-payment-summary')).toContainText('VL0123456789ABCDEF');
  expect(simulations).toHaveLength(0);
  await page.screenshot({ path: testInfo.outputPath('sandbox-sender-1280.png') });
  await dialog.getByRole('button', { name: 'Giao dịch', exact: true }).click();
  await expect(dialog.getByText('Đã gửi giao dịch thử tới SePay.', { exact: false })).toBeVisible();
  await expect(dialog.getByText('SEPAY SANDBOX', { exact: true })).toBeVisible();
  await expect(dialog).not.toContainText(/IPN/);
  expect(simulations).toHaveLength(1);
  expect(simulations[0]!.body).toEqual({ expectedVersion: 0 });
  expect(simulations[0]!.headers['idempotency-key']).toBeTruthy();
  await expect(dialog.getByRole('heading', { name: 'Đã xác nhận' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Kiểm tra trạng thái giao dịch' }).click();
  expect(simulations).toHaveLength(1);
  received = true;
  await expect(dialog.getByRole('heading', { name: 'Đã xác nhận' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(dialog.getByAltText('QR chuyển khoản đóng góp')).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

for (const mode of ['LIVE', 'DISABLED', 'UNKNOWN', 'TIMEOUT'] as const) {
  test(`Sandbox sender handles ${mode} without false confirmation or another POST`, async ({
    page,
  }) => {
    const rec = recording('member');
    let attempt: object | null =
      mode === 'UNKNOWN'
        ? {
            id: 9,
            status: 'UNKNOWN',
            senderAccountNumber: null,
            amount: 500000,
            issuedAt: '2026-11-16T15:00:00',
          }
        : null;
    let posts = 0;
    const traffic = await serve(page, rec, {
      'GET /donations/me': answer(200, paged([donation])),
      'GET /donations/55': answer(200, donation),
      'GET /donations/55/transfer-instructions': answer(200, bank(expiry(rec.meta.recordedAt))),
      'GET /donations/55/sandbox-payments': (route) =>
        route.fulfill({
          status: 200,
          json: envelope(200, {
            enabled: mode !== 'DISABLED',
            environment: mode === 'LIVE' ? 'LIVE' : 'SANDBOX',
            attempt,
          }),
        }),
      'POST /donations/55/sandbox-payments': async (route) => {
        posts++;
        attempt = {
          id: 9,
          status: 'UNKNOWN',
          senderAccountNumber: null,
          amount: 500000,
          issuedAt: '2026-11-16T15:00:00',
        };
        await route.abort('failed');
      },
    });
    await page.route('https://vietqr.app/**', qr);
    await signIn(page, rec);
    await go(page, '/donations');
    await page.getByRole('button', { name: 'Xem mã chuyển khoản' }).click();
    const dialog = page.getByRole('dialog', { name: 'Chuyển khoản đóng góp' });
    await expect(dialog.getByAltText('QR chuyển khoản đóng góp')).toBeVisible();
    if (mode === 'LIVE' || mode === 'DISABLED') {
      await expect(dialog.getByRole('button', { name: 'Giao dịch', exact: true })).toHaveCount(0);
      expect(posts).toBe(0);
    } else {
      if (mode === 'TIMEOUT') {
        await dialog.getByRole('button', { name: 'Giao dịch', exact: true }).click();
      }
      await expect(dialog.getByText('Chưa có kết quả chắc chắn.', { exact: false })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Giao dịch', exact: true })).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Kiểm tra trạng thái giao dịch' }).click();
      await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      await page.getByRole('button', { name: 'Xem mã chuyển khoản' }).click();
      await expect(dialog.getByText('Chưa có kết quả chắc chắn.', { exact: false })).toBeVisible();
      expect(posts).toBe(mode === 'TIMEOUT' ? 1 : 0);
    }
    await expect(dialog.getByRole('heading', { name: 'Đã xác nhận' })).toHaveCount(0);
    expect(traffic.misses).toEqual([]);
    expect(traffic.unauthorized).toEqual([]);
  });
}
