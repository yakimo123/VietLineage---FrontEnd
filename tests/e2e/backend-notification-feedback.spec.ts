import { expect, test, type Page } from '@playwright/test';
import {
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

// Intercepted fictional API contracts only; no real inbox or backend writes.
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API mode with intercepted responses.',
);
const capture = process.env.PHASE2_CAPTURE === 'true';
test.use({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'no-preference',
  video: capture ? 'on' : 'off',
});
const rec = recording('owner');

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function watchRows(page: Page) {
  await page.addInitScript(() => {
    const calls: { id: string; confirmation: boolean }[] = [];
    (window as unknown as { __notificationMotion: typeof calls }).__notificationMotion = calls;
    const native = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.matches('.notification-item[data-list-key]') && Array.isArray(frames)) {
        calls.push({
          id: this.getAttribute('data-list-key')!,
          confirmation: frames.some((frame) => frame.boxShadow !== undefined),
        });
      }
      return native.call(this, frames, options);
    };
  });
}
const motions = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          __notificationMotion: { id: string; confirmation: boolean }[];
        }
      ).__notificationMotion,
  );

async function open(page: Page, count = 3) {
  const state = {
    failure: 0,
    denied: false,
    gates: new Map<number, ReturnType<typeof deferred>>(),
    items: Array.from({ length: count }, (_, i) => ({
      id: 80 + i,
      sourceId: 80 + i,
      category: 'EVENT',
      clanId: 3,
      clanName: rec.meta.clan,
      referenceType: 'EVENT',
      referenceId: 1,
      branchId: null,
      kind: 'OTHER',
      title: `Lời nhắc sinh hoạt ${i + 1}`,
      status: 'SENT',
      createdAt: `2026-10-${String(21 - Math.floor(i / 12)).padStart(2, '0')}T${String(19 - (i % 12)).padStart(2, '0')}:00:00`,
    })),
    posted: [] as number[],
  };
  const handlers: Record<string, Handler> = {
    'GET /notifications/inbox': async (route, call) => {
      if (state.denied)
        return route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') });
      const index = Number(call.query.get('page') ?? 0);
      const filtered = state.items.filter(
        (item) => call.query.get('status') !== 'UNREAD' || item.status !== 'READ',
      );
      const ordered = call.query.get('sort') === 'oldest' ? [...filtered].reverse() : filtered;
      const content = ordered.slice(index * 20, (index + 1) * 20);
      await route.fulfill({
        json: envelope(200, {
          ...paged(content, 20),
          pageNumber: index,
          totalElements: filtered.length,
          unreadCount: state.items.filter((item) => item.status !== 'READ').length,
          totalPages: Math.ceil(filtered.length / 20),
          last: (index + 1) * 20 >= filtered.length,
        }),
      });
    },
  };
  for (const item of state.items) {
    handlers[`POST /notifications/inbox/${item.id}/read`] = async (route) => {
      state.posted.push(item.id);
      const gate = state.gates.get(item.id);
      if (gate) await gate.promise;
      if (state.failure === item.id)
        return route.fulfill({ status: 503, json: envelope(503, null, 'SERVICE_UNAVAILABLE') });
      item.status = 'READ';
      await route.fulfill({ status: 204 });
    };
  }
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  await go(page, '/notifications');
  await expect(page.locator('.notification-item')).toHaveCount(Math.min(20, count));
  return { state, traffic };
}

test('a delayed read changes neither status nor feedback before acknowledgement, then confirms the actual row', async ({
  page,
}) => {
  await watchRows(page);
  const { state, traffic } = await open(page);
  const gate = deferred();
  state.gates.set(80, gate);
  const row = page.locator('[data-notification-results] [data-list-key="80"]');
  await row.getByRole('button', { name: 'Đánh dấu đã đọc', exact: true }).click();
  await expect.poll(() => state.posted).toEqual([80]);
  await expect(row.getByText('Chưa đọc', { exact: true })).toBeVisible();
  expect((await motions(page)).filter((item) => item.confirmation)).toEqual([]);
  await expect(page.getByText('Đã đánh dấu đã đọc.', { exact: true })).toHaveCount(0);
  gate.release();
  await expect(row.getByText('Đã đọc', { exact: true })).toBeVisible();
  await expect(page.getByText('Đã đánh dấu đã đọc.', { exact: true })).toBeVisible();
  await expect
    .poll(async () =>
      (await motions(page)).filter((item) => item.confirmation).map((item) => item.id),
    )
    .toEqual(['80']);
  await expect(page.getByText('2 chưa đọc trong phạm vi lọc', { exact: true })).toBeVisible();
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('partial bulk success stays read, reports the partial result, and retry sends only remaining unread items', async ({
  page,
}) => {
  const { state } = await open(page);
  state.failure = 81;
  await page.getByRole('button', { name: 'Đánh dấu trang này đã đọc', exact: true }).click();
  await expect(
    page.getByText('Đã đánh dấu 1/3 thông báo. Các mục còn lại chưa được cập nhật.', {
      exact: true,
    }),
  ).toBeVisible();
  expect(state.posted).toEqual([80, 81]);
  await expect(
    page.locator('[data-list-key="80"]').getByText('Đã đọc', { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('[data-list-key="81"]').getByText('Chưa đọc', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('2 chưa đọc trong phạm vi lọc', { exact: true })).toBeVisible();
  state.failure = 0;
  await page.getByRole('button', { name: 'Đánh dấu trang này đã đọc', exact: true }).click();
  await expect(page.getByText('Đã đánh dấu 2 thông báo là đã đọc.', { exact: true })).toBeVisible();
  expect(state.posted).toEqual([80, 81, 81, 82]);
  await expect(page.getByText('0 chưa đọc trong phạm vi lọc', { exact: true })).toBeVisible();
});

test('reading in the unread tab removes the acknowledged row and restores a useful keyboard focus', async ({
  page,
}) => {
  await open(page);
  await page.getByLabel('Trạng thái', { exact: true }).selectOption('UNREAD');
  const button = page
    .locator('[data-list-key="80"]')
    .getByRole('button', { name: 'Đánh dấu đã đọc', exact: true });
  await button.focus();
  await button.press('Enter');
  await expect(page.locator('[data-list-key="80"]')).toHaveCount(0);
  await expect(page.locator('.notification-results')).toBeFocused();
  await expect(page.locator('[data-notification-results] .notification-item')).toHaveCount(2);
});

test('a long inbox paginates and labels the page-only bulk action honestly', async ({ page }) => {
  const { state } = await open(page, 36);
  await expect(
    page.getByRole('button', { name: 'Đánh dấu trang này đã đọc', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
  await expect(page.locator('.notification-item')).toHaveCount(16);
  await page.getByRole('button', { name: 'Đánh dấu trang này đã đọc', exact: true }).click();
  await expect(
    page.getByText('Đã đánh dấu 16 thông báo là đã đọc.', { exact: true }),
  ).toBeVisible();
  expect(state.posted).toEqual(Array.from({ length: 16 }, (_, i) => 100 + i));
  await page.getByLabel('Sắp xếp', { exact: true }).selectOption('oldest');
  await expect(page.locator('.notification-item')).toHaveCount(20);
  await expect(page.locator('.notification-item').first()).toHaveAttribute('data-list-key', '115');
});

test('reduced motion preserves read feedback and counts without animating any notification row', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchRows(page);
  await open(page);
  await page
    .locator('[data-list-key="80"]')
    .getByRole('button', { name: 'Đánh dấu đã đọc', exact: true })
    .click();
  await expect(page.getByText('Đã đánh dấu đã đọc.', { exact: true })).toBeVisible();
  expect(await motions(page)).toEqual([]);
  await expect(page.getByText('2 chưa đọc trong phạm vi lọc', { exact: true })).toBeVisible();
});

test('a refused inbox refresh removes private rows instead of retaining them for a transition', async ({
  page,
}) => {
  const { state } = await open(page);
  state.denied = true;
  await page
    .locator('[data-list-key="80"]')
    .getByRole('button', { name: 'Đánh dấu đã đọc', exact: true })
    .click();
  await expect(page.locator('[data-notification-results] [data-list-key]')).toHaveCount(0);
  await expect(page.locator('main')).toContainText(/quyền|truy cập/i);
  await expect(
    page.getByRole('button', { name: 'Đánh dấu trang này đã đọc', exact: true }),
  ).toBeDisabled();
  await expect(page.locator('.notification-results')).toHaveCount(0);
  await expect(page.getByText(/\d+ chưa đọc trong phạm vi lọc/)).toHaveCount(0);
});

test('demo notification feedback with fictional API data', async ({ page }, testInfo) => {
  test.skip(!capture, 'Explicit before/after capture only.');
  await open(page);
  await page.screenshot({ path: testInfo.outputPath('notifications-before.png'), fullPage: true });
  await page.waitForTimeout(500);
  await page
    .locator('.notification-item')
    .first()
    .getByRole('button', { name: 'Đánh dấu đã đọc', exact: true })
    .click();
  await expect(page.getByText('Đã đánh dấu đã đọc.', { exact: true })).toBeVisible();
  await page.waitForTimeout(700);
  await page.getByLabel('Trạng thái', { exact: true }).selectOption('UNREAD');
  await page.waitForTimeout(600);
  await page.screenshot({ path: testInfo.outputPath('notifications-after.png'), fullPage: true });
});
