import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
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
  type Call,
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode restoration contracts with recorded reads; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

// The dev server allows the loopback storage of the local stack (vite.config.ts).
const storage = 'http://127.0.0.1:19000';
const photo = readFileSync(new URL('../../public/assets/ceremony-01.jpg', import.meta.url));
const webp = readFileSync(
  new URL('../../public/assets/website-themes/rong-may/rong-tron.webp', import.meta.url),
);
const later = '2026-12-31T00:00:00Z';

type Request = {
  requestId: number;
  clanId: number;
  periodId: number | null;
  version: number;
  status: string;
  quotaState: string;
  mode: string;
  queuedAt: string;
  completedAt: string | null;
  errorCode: string | null;
  hasResult: boolean;
  aiAssisted: boolean;
  savedAlbumId?: number | null;
  savedMediaAssetId?: number | null;
};
function request(
  requestId: number,
  status: string,
  quotaState: string,
  extra: Partial<Request> = {},
) {
  return {
    requestId,
    clanId: 3,
    periodId: 4,
    version: 0,
    status,
    quotaState,
    mode: 'RESTORE',
    queuedAt: '2026-10-20T02:00:00Z',
    completedAt: null,
    errorCode: null,
    hasResult: status === 'DONE',
    aiAssisted: true,
    ...extra,
  } satisfies Request;
}
const signed = (kind: string, id: number, method: 'PUT' | 'GET') => ({
  url: `${storage}/vietlineage-evidence/restoration/${kind}/3/${id}?X-Amz-Signature=fixture`,
  httpMethod: method,
  expiresAt: later,
  requiredHeaders: method === 'PUT' ? { 'content-type': 'image/jpeg' } : {},
});

/** Answers like BE 9faa078 `module/restoration` for clan 3, kept in memory. */
function service(seed: { requests?: Request[]; free?: boolean; unavailable?: boolean } = {}) {
  const state = {
    usage: seed.free
      ? {
          periodId: null,
          limit: 0,
          consumed: 0,
          reserved: 0,
          remaining: 0,
          startsAt: null,
          endsAt: null,
        }
      : {
          periodId: 4,
          limit: 3,
          consumed: 1,
          reserved: 1,
          remaining: 1,
          startsAt: '2026-10-01T00:00:00Z',
          endsAt: '2026-10-31T00:00:00Z',
        },
    requests: [...(seed.requests ?? [])],
    unavailable: seed.unavailable ?? false,
    tickets: 0,
    storage: [] as { method: string; url: string; headers: Record<string, string> }[],
  };
  const handlers: Record<string, Handler> = {
    'GET /clans/3/media-albums': answer(200, paged([], 12)),
    'GET /clans/3/restoration-usage': (route) =>
      route.fulfill({ status: 200, json: envelope(200, state.usage) }),
    'GET /clans/3/restoration-requests': (route, call) => {
      const status = call.query.get('status');
      const items = [...state.requests]
        .filter((item) => !status || item.status === status)
        .sort((a, b) => b.requestId - a.requestId);
      return route.fulfill({
        status: 200,
        json: envelope(200, paged(items, 10)),
      });
    },
    'POST /clans/3/restoration-uploads': (route) => {
      state.tickets += 1;
      const uploadId = 50 + state.tickets;
      handlers[`POST /clans/3/restoration-uploads/${uploadId}/finalize`] = answer(200, {
        uploadId,
        version: 2,
        status: 'VERIFIED',
        expiresAt: later,
        file: null,
      });
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          uploadId,
          version: 0,
          status: 'PENDING',
          expiresAt: later,
          file: signed('pending', uploadId, 'PUT'),
        }),
      });
    },
    'POST /clans/3/restoration-requests': (route, call) => {
      if (state.unavailable)
        return route.fulfill({ status: 503, json: envelope(503, null, 'RESTORATION_UNAVAILABLE') });
      const body = call.body as { mode: string };
      const created = request(31, 'PENDING', 'RESERVED', {
        mode: body.mode,
        queuedAt: '2026-10-21T03:00:00Z',
      });
      state.requests.push(created);
      state.usage = {
        ...state.usage,
        reserved: state.usage.reserved + 1,
        remaining: state.usage.remaining - 1,
      };
      track(created.requestId);
      return route.fulfill({ status: 202, json: envelope(202, created) });
    },
  };
  function track(id: number) {
    handlers[`GET /clans/3/restoration-requests/${id}`] = (route) => {
      const found = state.requests.find((item) => item.requestId === id);
      return route.fulfill({
        status: found ? 200 : 404,
        json: found ? envelope(200, found) : envelope(404, null, 'RESTORATION_NOT_FOUND'),
      });
    };
    handlers[`POST /clans/3/restoration-requests/${id}/cancel`] = (route) => {
      const index = state.requests.findIndex((item) => item.requestId === id);
      const cancelled = {
        ...state.requests[index]!,
        status: 'CANCELLED',
        quotaState: 'RELEASED',
        version: state.requests[index]!.version + 1,
        completedAt: '2026-10-21T03:05:00Z',
      };
      state.requests[index] = cancelled;
      state.usage = {
        ...state.usage,
        reserved: state.usage.reserved - 1,
        remaining: state.usage.remaining + 1,
      };
      return route.fulfill({ status: 200, json: envelope(200, cancelled) });
    };
    handlers[`GET /clans/3/restoration-requests/${id}/original`] = answer(
      200,
      signed('original', id, 'GET'),
    );
    handlers[`GET /clans/3/restoration-requests/${id}/result`] = answer(
      200,
      signed('result', id, 'GET'),
    );
  }
  state.requests.forEach((item) => track(item.requestId));
  return { state, handlers };
}

async function open(page: Page, role: 'owner' | 'member', seed?: Parameters<typeof service>[0]) {
  const rec = recording(role);
  const errors = watchConsole(page);
  const { state, handlers } = service(seed);
  await page.route(`${storage}/**`, async (route) => {
    const sent = route.request();
    state.storage.push({ method: sent.method(), url: sent.url(), headers: sent.headers() });
    if (sent.method() === 'PUT') return route.fulfill({ status: 200, body: '' });
    return route.fulfill({ status: 200, contentType: 'image/jpeg', body: photo });
  });
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  return { state, traffic, errors, handlers };
}
const restorationWrites = (writes: Call[]) =>
  writes.filter((call) => call.path.includes('/restoration-'));

test('the owner sends an old picture: ticket, signed store without the session, server check, one request', async ({
  page,
}, testInfo) => {
  const { state, traffic, errors } = await open(page, 'owner');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Phục hồi ảnh AI', exact: true })
    .click();
  await expect(page).toHaveURL(/\/restoration$/);
  await expect(page.getByRole('heading', { name: 'Phục hồi ảnh AI', exact: true })).toBeVisible();
  const slots = page.locator('.api-restoration-usage');
  await expect(slots).toContainText('1/3 lượt còn lại');
  await expect(slots).toContainText('Đã dùng 1 lượt · Đang giữ 1 lượt cho yêu cầu chưa xong');
  await expect(page.getByText('Chưa có yêu cầu nào.', { exact: false })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: 'ảnh cụ tổ.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  await expect(page.getByRole('img', { name: 'Ảnh đã chọn: ảnh cụ tổ.jpg' })).toBeVisible();
  await page.getByRole('radio', { name: /^Phục hồi và tô màu/ }).check();
  const send = page.getByRole('button', { name: 'Gửi phục hồi (1 lượt)' });
  await send.click();
  await expect(page.getByRole('alert')).toContainText('Hãy xác nhận quyền dùng ảnh');
  expect(restorationWrites(traffic.writes)).toEqual([]);

  await page.getByRole('checkbox', { name: 'Tôi có quyền dùng ảnh này cho dòng họ.' }).check();
  await page
    .getByRole('checkbox', { name: /Tôi đồng ý để hệ thống gửi ảnh tới dịch vụ AI/ })
    .check();
  await send.click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã gửi yêu cầu #31' })).toContainText(
    'nếu không thành công, lượt được hoàn',
  );
  const writes = restorationWrites(traffic.writes);
  expect(writes.map((call) => [call.method, call.path, call.body])).toEqual([
    ['POST', '/clans/3/restoration-uploads', { contentType: 'image/jpeg', fileSize: photo.length }],
    ['POST', '/clans/3/restoration-uploads/51/finalize', { expectedVersion: 0 }],
    [
      'POST',
      '/clans/3/restoration-requests',
      { uploadId: 51, uploadVersion: 2, mode: 'RESTORE_AND_COLORIZE' },
    ],
  ]);
  expect(writes[2]!.headers['idempotency-key']).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  // The picture goes straight to the signed store, never with the account's session.
  expect(state.storage.map((call) => [call.method, call.url])).toContainEqual([
    'PUT',
    signed('pending', 51, 'PUT').url,
  ]);
  const put = state.storage.find((call) => call.method === 'PUT')!;
  expect(put.headers['content-type']).toBe('image/jpeg');
  expect(put.headers.authorization).toBeUndefined();
  expect(put.headers.cookie).toBeUndefined();

  const row = page.locator('.api-restoration-request').filter({ hasText: 'Yêu cầu #31' });
  await expect(row).toContainText('Đang chờ xử lý');
  await expect(row).toContainText('Phục hồi và tô màu');
  await expect(row).toContainText('Đang giữ 1 lượt');
  await expect(slots).toContainText('0/3 lượt còn lại');
  await expect(send).toBeDisabled();
  await expect(page.getByText('Dòng họ đã dùng hết lượt phục hồi của kỳ gói này.')).toBeVisible();
  await expectPlainWords(page, 'restoration');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: testInfo.outputPath('restoration-sent.png') });
  expect(traffic.unauthorized).toEqual([]);
  expect(errors).toEqual([]);
});

test('a chosen picture not sent yet is not lost silently when the owner leaves the page', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, 'owner');
  const sidebar = page.locator('aside.desktop-sidebar');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  await sidebar.getByRole('link', { name: 'Phục hồi ảnh AI', exact: true }).click();
  await expect(page).toHaveURL(/\/restoration$/);
  await expect(page.getByRole('heading', { name: 'Phục hồi ảnh AI', exact: true })).toBeVisible();
  // Nothing chosen yet: the menu leaves at once.
  await sidebar.getByRole('link', { name: 'Bảng điều khiển' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Phục hồi ảnh AI', exact: true })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: 'ảnh cụ tổ.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  const chosen = page.getByRole('img', { name: 'Ảnh đã chọn: ảnh cụ tổ.jpg' });
  await expect(chosen).toBeVisible();
  await page.getByRole('radio', { name: /^Phục hồi và tô màu/ }).check();

  // Another menu asks first; staying keeps the picture and the choice.
  await sidebar.getByRole('link', { name: 'Bảng điều khiển' }).click();
  const leave = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' });
  await expect(leave).toBeVisible();
  await expect(leave).toContainText('Ảnh đã chọn chưa được gửi phục hồi.');
  await leave.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page).toHaveURL(/\/restoration$/);
  await expect(chosen).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Phục hồi và tô màu/ })).toBeChecked();

  // Choosing to drop it leaves, and nothing was sent.
  await sidebar.getByRole('link', { name: 'Bảng điều khiển' }).click();
  await leave.getByRole('button', { name: 'Bỏ thay đổi' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(restorationWrites(traffic.writes)).toEqual([]);
  expect(errors).toEqual([]);
});

test('a legacy 503 request polls through automatic retry and quota release without resubmitting', async ({
  page,
}) => {
  const { state, traffic } = await open(page, 'owner', {
    requests: [request(14, 'UNKNOWN', 'RESERVED', { errorCode: 'PROVIDER_HTTP_503' })],
  });
  await go(page, '/restoration');
  const card = page.locator('.api-restoration-request').filter({ hasText: 'Yêu cầu #14' });
  await expect(card).toContainText('Chưa rõ kết quả');

  state.requests[0] = request(14, 'PENDING', 'RESERVED', {
    version: 1,
    errorCode: 'PROVIDER_HTTP_503',
  });
  await expect(card).toContainText('Hệ thống sẽ tự thử lại', { timeout: 10_000 });
  await expect(card).toContainText('Đang giữ 1 lượt');

  state.requests[0] = request(14, 'FAILED', 'RELEASED', {
    version: 2,
    errorCode: 'PROVIDER_503_RETRIES_EXHAUSTED',
    completedAt: '2026-12-24T01:00:00Z',
  });
  state.usage.reserved = 0;
  state.usage.remaining = 2;
  await expect(card).toContainText('Đã hoàn lượt', { timeout: 10_000 });
  await expect(card).toContainText('sau 3 lần thử lại');
  await expect(card.getByRole('button', { name: 'Tạo lại', exact: true })).toBeVisible();
  expect(restorationWrites(traffic.writes)).toEqual([]);
});

test('a finished request shows both pictures from short-lived links and a waiting one can be cancelled', async ({
  page,
}, testInfo) => {
  const { state, traffic, errors } = await open(page, 'owner', {
    requests: [
      request(11, 'FAILED', 'RELEASED', {
        errorCode: 'PROVIDER_NO_IMAGE',
        completedAt: '2026-10-20T02:03:00Z',
      }),
      request(12, 'DONE', 'CONSUMED', {
        mode: 'RESTORE_AND_COLORIZE',
        completedAt: '2026-10-20T02:04:00Z',
      }),
      request(13, 'PENDING', 'RESERVED'),
    ],
  });
  await page.route(`${storage}/vietlineage-evidence/restoration/result/3/12**`, (route) => {
    const sent = route.request();
    state.storage.push({ method: sent.method(), url: sent.url(), headers: sent.headers() });
    return route.fulfill({ status: 200, contentType: 'image/webp', body: webp });
  });
  await go(page, '/restoration');
  const failed = page.locator('.api-restoration-request').filter({ hasText: 'Yêu cầu #11' });
  await expect(failed).toContainText('Không thành công');
  await expect(failed).toContainText('Lý do: dịch vụ AI không trả về ảnh.');
  await expect(failed).toContainText('Đã hoàn lượt');
  await expect(failed.getByRole('button', { name: 'Hủy yêu cầu' })).toHaveCount(0);

  const done = page.locator('.api-restoration-request').filter({ hasText: 'Yêu cầu #12' });
  await expect(done.getByRole('button', { name: 'Đang xem' })).toBeVisible();
  const original = page.getByRole('img', { name: 'Ảnh gốc của yêu cầu #12' });
  const restored = page.getByRole('img', { name: 'Bản phục hồi do AI xử lý của yêu cầu #12' });
  await expect(original).toBeVisible();
  await expect(restored).toBeVisible();
  expect(await restored.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(
    0,
  );
  await expect(page.getByRole('link', { name: 'Tải bản phục hồi' })).toHaveAttribute(
    'download',
    'phuc-hoi-12.webp',
  );
  await expect(page.getByRole('link', { name: 'Tải ảnh gốc' })).toHaveAttribute(
    'download',
    'anh-goc-12.jpg',
  );
  // Slider comparison mode and request detail refresh work with the real fetched blobs.
  await page.getByRole('button', { name: 'Kéo so sánh' }).click();
  const slider = page.getByRole('slider', {
    name: 'Thanh kéo đối chiếu bản gốc và bản phục hồi',
  });
  await expect(slider).toBeVisible();
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('51');
  await page.getByRole('button', { name: 'Song song' }).click();
  await page.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  // Status filter queries BE with ?status=...
  await page
    .getByRole('group', { name: 'Lọc theo trạng thái' })
    .getByRole('button', { name: 'Đã xong' })
    .click();
  await expect(page.locator('.api-restoration-request')).toHaveCount(1);
  await page
    .getByRole('group', { name: 'Lọc theo trạng thái' })
    .getByRole('button', { name: 'Tất cả' })
    .click();
  await expect(page.locator('.api-restoration-request')).toHaveCount(3);
  // The pictures are fetched as files: the short-lived address never carries the session or shows up.
  const reads = state.storage.filter((call) => call.method === 'GET');
  expect(reads.map((call) => new URL(call.url).pathname).sort()).toEqual([
    '/vietlineage-evidence/restoration/original/3/12',
    '/vietlineage-evidence/restoration/result/3/12',
  ]);
  for (const call of reads) {
    expect(call.headers.authorization).toBeUndefined();
    expect(call.headers.cookie).toBeUndefined();
  }
  expect(await page.locator('img[src^="http"]').count()).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('restoration-done.png') });

  const waiting = page.locator('.api-restoration-request').filter({ hasText: 'Yêu cầu #13' });
  await waiting.getByRole('button', { name: 'Hủy yêu cầu' }).click();
  const confirm = page.getByRole('dialog', { name: 'Hủy yêu cầu phục hồi này?' });
  await expect(confirm).toContainText('hoàn 1 lượt');
  await confirm.getByRole('button', { name: 'Hủy yêu cầu' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã hủy yêu cầu #13' })).toBeVisible();
  await expect(waiting).toContainText('Đã hủy');
  await expect(waiting).toContainText('Đã hoàn lượt');
  await expect(page.locator('.api-restoration-usage')).toContainText('2/3 lượt còn lại');
  expect(
    restorationWrites(traffic.writes).map((call) => [call.method, call.path, call.body]),
  ).toEqual([['POST', '/clans/3/restoration-requests/13/cancel', { expectedVersion: 0 }]]);
  expect(errors).toEqual([]);
});

test('a server without the service switched on keeps the slot, and a retry is not charged twice', async ({
  page,
}) => {
  const { state, traffic, errors } = await open(page, 'owner', { unavailable: true });
  await go(page, '/restoration');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'ảnh cũ.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  await page.getByRole('checkbox', { name: 'Tôi có quyền dùng ảnh này cho dòng họ.' }).check();
  await page
    .getByRole('checkbox', { name: /Tôi đồng ý để hệ thống gửi ảnh tới dịch vụ AI/ })
    .check();
  const send = page.getByRole('button', { name: 'Gửi phục hồi (1 lượt)' });
  await send.click();
  const problem = page
    .locator('.workspace-problem')
    .filter({ hasText: 'Hệ thống chưa bật phục hồi ảnh' });
  await expect(problem).toContainText('chưa cấu hình dịch vụ AI');
  await expect(problem).toContainText('chưa trừ lượt');
  await send.click();
  await expect
    .poll(
      () =>
        restorationWrites(traffic.writes).filter((call) => call.path.endsWith('-requests')).length,
    )
    .toBe(2);
  const requests = traffic.writes.filter((call) => call.path.endsWith('/restoration-requests'));
  expect(requests[0]!.headers['idempotency-key']).toBe(requests[1]!.headers['idempotency-key']);
  // The checked picture is reused: one ticket, one upload, one check.
  expect(state.tickets).toBe(1);
  expect(state.storage.filter((call) => call.method === 'PUT')).toHaveLength(1);
  await expect(page.locator('.api-restoration-usage')).toContainText('1/3 lượt còn lại');
  await expect(page.getByText('Chưa có yêu cầu nào.', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('if finalizing an uploaded picture fails, checking upload status recovers it without re-uploading', async ({
  page,
}) => {
  const { state, traffic, errors } = await open(page, 'owner');
  let finalizeFailed = false;
  await page.route('**/api/v1/clans/3/restoration-uploads/*/finalize', async (route) => {
    if (!finalizeFailed) {
      finalizeFailed = true;
      return route.fulfill({ status: 503, json: envelope(503, null, 'SERVICE_UNAVAILABLE') });
    }
    return route.fulfill({
      status: 200,
      json: envelope(200, {
        uploadId: 51,
        version: 2,
        status: 'VERIFIED',
        expiresAt: later,
        file: null,
      }),
    });
  });
  await page.route('**/api/v1/clans/3/restoration-uploads/51', async (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          uploadId: 51,
          version: 2,
          status: 'VERIFIED',
          expiresAt: later,
          file: null,
        }),
      });
    }
    return route.fallback();
  });
  await go(page, '/restoration');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'ảnh cụ.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  await page.getByRole('checkbox', { name: 'Tôi có quyền dùng ảnh này cho dòng họ.' }).check();
  await page
    .getByRole('checkbox', { name: /Tôi đồng ý để hệ thống gửi ảnh tới dịch vụ AI/ })
    .check();
  await page.getByRole('button', { name: 'Gửi phục hồi (1 lượt)' }).click();
  await expect(page.getByText('Tệp tải lên #51:')).toBeVisible();
  await page.getByRole('button', { name: 'Kiểm tra lại tệp' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Hệ thống đã xác nhận tệp ảnh vừa tải lên.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Gửi phục hồi (1 lượt)' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã gửi yêu cầu #31' })).toBeVisible();
  expect(state.tickets).toBe(1);
  expect(state.storage.filter((call) => call.method === 'PUT')).toHaveLength(1);
  expect(
    restorationWrites(traffic.writes).filter(
      (call) => call.path === '/clans/3/restoration-requests',
    ),
  ).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('a clan without a paid period has no slots and is pointed to the plans', async ({ page }) => {
  const { traffic, errors } = await open(page, 'owner', { free: true });
  await go(page, '/restoration');
  await expect(page.locator('.api-restoration-usage')).toContainText(
    'Dòng họ chưa có lượt phục hồi ảnh.',
  );
  await expect(
    page.locator('.api-restoration-usage').getByRole('link', { name: 'Xem gói dịch vụ' }),
  ).toHaveAttribute('href', '/subscription');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'ảnh cũ.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  await expect(page.getByRole('button', { name: 'Gửi phục hồi (1 lượt)' })).toBeDisabled();
  await expect(page.getByText('Gói hiện tại của dòng họ chưa có lượt phục hồi ảnh.')).toBeVisible();
  expect(restorationWrites(traffic.writes)).toEqual([]);
  expect(errors).toEqual([]);
});

test('an active member opens restoration and submits a private request using shared credits', async ({
  page,
}) => {
  const { traffic, errors } = await open(page, 'member');
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hoạt động dòng họ', exact: true })
    .click();
  await expect(
    page
      .locator('aside.desktop-sidebar')
      .getByRole('link', { name: 'Phục hồi ảnh AI', exact: true }),
  ).toBeVisible();
  await go(page, '/restoration');
  await expect(page).toHaveURL(/\/restoration$/);
  await expect(page.locator('.api-restoration-usage')).toContainText(
    'Lượt dùng chung cho cả dòng họ',
  );
  await expect(
    page.locator('.api-restoration-page').getByRole('link', { name: 'Gói dịch vụ', exact: true }),
  ).toHaveCount(0);
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'anh-cu.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(page.getByRole('img', { name: 'Ảnh đã chọn: anh-cu.jpg' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Tôi có quyền dùng ảnh này cho dòng họ.' }).check();
  await page
    .getByRole('checkbox', { name: /Tôi đồng ý để hệ thống gửi ảnh tới dịch vụ AI/ })
    .check();
  await page.getByRole('button', { name: 'Gửi phục hồi (1 lượt)' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã gửi yêu cầu #31' })).toBeVisible();
  expect(restorationWrites(traffic.writes)).toHaveLength(3);
  await expectPlainWords(page, 'restoration member');
  // Legacy /heritage/restore redirects cleanly to /restoration.
  await go(page, '/heritage/restore');
  await expect(page).toHaveURL(/\/restoration$/);
  expect(errors).toEqual([]);
});

test('an owner the server still refuses (e.g. email not verified) is told the same', async ({
  page,
}) => {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /clans/3/restoration-usage': answer(403, null, 'RESTORATION_ACCESS_DENIED'),
  });
  await signIn(page, rec);
  await go(page, '/restoration');
  await expect(
    page.getByRole('heading', { name: 'Chưa có quyền dùng phục hồi ảnh AI' }),
  ).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  expect(
    new Set(
      traffic.calls.filter((call) => call.path.includes('/restoration')).map((call) => call.path),
    ),
  ).toEqual(new Set(['/clans/3/restoration-usage']));
  expect(restorationWrites(traffic.writes)).toEqual([]);
  expect(errors).toEqual([]);
});
