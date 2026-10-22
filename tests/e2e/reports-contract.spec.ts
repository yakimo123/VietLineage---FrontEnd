import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

/**
 * Reports on the Stitch "Yêu cầu & phản ánh" screen. Reads of the fictional demo clan are
 * replayed (tests/fixtures/api-stitch/owner.json); each test answers the report calls itself.
 * Intercepted contracts only: not evidence that the report policy is approved.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode intercepted contracts only; not live policy approval.',
);

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const receipt = {
  id: 30,
  version: 2,
  status: 'PENDING',
  submittedAt: '2026-10-20T08:00:00Z',
  updatedAt: '2026-10-20T08:00:00Z',
  reviewAvailability: 'INDEPENDENT_REVIEW_REQUIRED',
};
const privateWords = 'Tư liệu cần đối chiếu độc lập.';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
});

test('a report keeps its words and request through an unclear failure and never claims it was sent', async ({
  page,
}) => {
  const rec = recording('owner');
  const bodies: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    // The clan page exists for members, so it can be the subject of a report.
    'GET /clans/3/website/content': answer(200, {
      slug: 'ho-le-dinh-trinh-dien',
      title: 'Họ Lê Đình — Tiên Điền',
      description: 'Trang nội bộ của dòng họ.',
      theme: 'DEFAULT',
    }),
    'POST /clans/3/reports': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      // First an answer that leaves it unknown whether anything was kept, then the closed gate.
      await (bodies.length === 1
        ? route.fulfill({ status: 500, json: envelope(500, null, 'REPORT_INTERNAL_ERROR') })
        : route.fulfill({ status: 503, json: envelope(503, null, 'REPORT_POLICY_UNAVAILABLE') }));
    },
  });
  await signIn(page, rec);
  await go(page, '/requests');
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByText('Trang dòng họ', { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: /Trang dòng họ/ })).toBeChecked();
  const words = dialog.getByLabel('Điều bạn thấy chưa đúng');
  await words.fill('Tài liệu lịch sử này cần được đối chiếu.');
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Chưa rõ phản ánh đã được ghi nhận');
  await expect(words).toHaveValue('Tài liệu lịch sử này cần được đối chiếu.');
  await expectPlainWords(page, 'unclear report failure');
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect.poll(() => bodies.length).toBe(2);
  // The retry is the very same request, so the server can recognise it instead of keeping two.
  expect(bodies[0]).toEqual(bodies[1]);
  expect(bodies[0]).toMatchObject({
    target: { type: 'CLAN_WEBSITE' },
    reasonCode: 'CONTENT_INACCURACY',
    description: 'Tài liệu lịch sử này cần được đối chiếu.',
    concernsOwner: false,
  });
  expect(String(bodies[0]!.requestId)).toMatch(uuidV4);
  await expect(dialog.getByText('Gửi phản ánh trực tuyến đang hoàn thiện')).toBeVisible();
  await expect(words).toHaveValue('Tài liệu lịch sử này cần được đối chiếu.');
  await expect(dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toHaveCount(0);
  await expect(page.getByText(/Đã gửi phản ánh/)).toHaveCount(0);
  await expectPlainWords(page, 'closed report intake');
  await expectNoSideScroll(page);
  // Reopening shows the known state at once instead of inviting another doomed attempt.
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(
    page.locator('dialog[open]').getByText('Gửi phản ánh trực tuyến đang hoàn thiện'),
  ).toBeVisible();
  await expect(page.locator('dialog[open]').getByLabel('Điều bạn thấy chưa đúng')).toBeHidden();
  expect(bodies).toHaveLength(2);
  expect(traffic.misses).toEqual([]);
});

test('a report waiting for an independent reviewer stays private and offers no owner action', async ({
  page,
}) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /clans/3/reports': answer(200, paged([{ ...receipt, contentAvailable: false }], 12)),
  });
  await signIn(page, rec);
  await go(page, '/requests');
  await page.getByRole('button', { name: 'Phản ánh về dòng họ', exact: true }).click();
  const card = page.locator('.requests-report').filter({ hasText: 'Phản ánh về dòng họ' });
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('heading', { name: 'Nội dung được giữ kín' })).toBeVisible();
  await expect(card.getByText(/cần người kiểm duyệt độc lập/)).toBeVisible();
  await expect(card.getByText('Chờ xem xét')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhận xem xét' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kết luận' })).toHaveCount(0);
  await expect(page.getByText(privateWords)).toHaveCount(0);
  // Neither the private detail nor its history is asked for.
  const reads = traffic.calls.map((call) => call.path);
  expect(reads).not.toContain('/clans/3/reports/30');
  expect(reads.some((path) => /\/reports\/\d+\/history$/.test(path))).toBe(false);
  await expectPlainWords(page, 'private report');
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('a conclusion refused because the content changed keeps the note and is not retried blindly', async ({
  page,
}) => {
  const rec = recording('owner');
  let changed = false;
  const open = {
    ...receipt,
    status: 'REVIEWING',
    reviewAvailability: 'AVAILABLE',
    updatedAt: '2026-10-20T09:00:00Z',
  };
  const detail: Handler = (route) =>
    route.fulfill({
      json: envelope(200, {
        ...open,
        submittedContent: {
          target: { type: 'CLAN_WEBSITE' },
          reasonCode: 'CONTENT_INACCURACY',
          description: privateWords,
          concernsOwner: false,
        },
        review: {
          reviewerId: rec.meta.user.id,
          startedAt: '2026-10-20T09:00:00Z',
          submittedTargetVersion: 7,
          reviewedTargetVersion: 7,
          // The clan page was edited while the conclusion was being written.
          currentTargetVersion: changed ? 8 : 7,
        },
      }),
    });
  const conclusions: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    'GET /clans/3/reports': answer(
      200,
      paged(
        [
          {
            ...open,
            contentAvailable: true,
            target: { type: 'CLAN_WEBSITE' },
            reasonCode: 'CONTENT_INACCURACY',
          },
        ],
        12,
      ),
    ),
    'GET /clans/3/reports/30': detail,
    'POST /clans/3/reports/30/conclusion': async (route, call) => {
      conclusions.push(call.body as Record<string, unknown>);
      changed = true;
      await route.fulfill({ status: 409, json: envelope(409, null, 'REPORT_TARGET_CHANGED') });
    },
  });
  await signIn(page, rec);
  await go(page, '/requests');
  await page.getByRole('button', { name: 'Phản ánh về dòng họ', exact: true }).click();
  await expect(page.getByText(privateWords)).toBeVisible();
  await page.getByRole('button', { name: 'Kết luận', exact: true }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Kết luận phản ánh' })).toBeVisible();
  await dialog.getByLabel('Kết quả').selectOption({ label: 'Cần thêm thông tin để xem xét.' });
  const note = dialog.getByLabel('Ghi chú cho người gửi');
  await note.fill('Chưa đủ chứng cứ để kết luận chính xác.');
  await dialog.getByRole('button', { name: 'Lưu kết luận' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Nội dung được phản ánh vừa thay đổi');
  await expect(note).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
  expect(conclusions).toEqual([
    {
      expectedVersion: 2,
      expectedTargetVersion: 7,
      decision: 'REJECTED',
      outcomeCode: 'INSUFFICIENT_INFORMATION',
      note: 'Chưa đủ chứng cứ để kết luận chính xác.',
    },
  ]);
  expect(conclusions[0]).not.toHaveProperty('actionReference');
  // Read again: the content moved on after review started, so "not adjusted" cannot be saved.
  await expect(dialog.getByRole('status')).toContainText(
    'không thể ghi kết luận “không điều chỉnh”',
  );
  await expect(dialog.getByRole('button', { name: 'Lưu kết luận' })).toBeDisabled();
  await expect(note).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
  await expectPlainWords(page, 'conclusion conflict');
  // Closing with a written note asks first; staying keeps every word.
  await page.keyboard.press('Escape');
  const confirm = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(note).toHaveValue('Chưa đủ chứng cứ để kết luận chính xác.');
  await dialog.getByRole('button', { name: 'Quay lại' }).click();
  await confirm.getByRole('button', { name: 'Bỏ thay đổi' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(conclusions).toHaveLength(1);
  // The list behind the dialog was read again after the refusal.
  expect(
    traffic.calls.filter((call) => call.method === 'GET' && call.path === '/clans/3/reports')
      .length,
  ).toBeGreaterThan(1);
  expect(traffic.misses).toEqual([]);
});
