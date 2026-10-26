import { expect, test, type Page, type Route } from '@playwright/test';
import {
  envelope,
  expectNoSideScroll,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

/** Fictional intercepted API contracts. No live backend write or private record is used. */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API-mode intercepted contracts, not live backend evidence.',
);
const capturing = process.env.PHASE3_CAPTURE === 'true';
test.use({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'no-preference',
  trace: 'off',
  screenshot: 'off',
  video: capturing ? { mode: 'on', size: { width: 1440, height: 1000 } } : 'off',
});

const rec = recording('owner');
const event = (
  id: number,
  name: string,
  startTime: string,
  endTime: string,
  type = 'CLAN_MEETING',
) => ({
  id,
  clanId: 3,
  organizerId: rec.meta.user.id,
  name,
  type,
  status: 'PUBLISHED',
  startTime,
  endTime,
  version: 0,
  timeZone: 'Asia/Ho_Chi_Minh',
});
const events = [
  event(901, 'Họp gia đình đầu tháng', '2026-10-10T09:00:00', '2026-10-10T11:00:00'),
  event(902, 'Ngày giỗ cụ Lê Đình Phúc', '2026-10-20T08:00:00', '2026-10-20T12:00:00', 'MEMORIAL'),
  event(903, 'Gặp mặt hai ngày', '2026-10-10T20:00:00', '2026-10-12T00:00:00'),
  event(904, 'Hội ngộ tháng mười một', '2026-11-05T09:00:00', '2026-11-05T11:00:00'),
  event(905, 'Gặp mặt cuối năm', '2026-12-15T09:00:00', '2026-12-15T11:00:00'),
];
const day = (page: Page, date: string) =>
  page.getByRole('button', { name: `Chọn ngày ${date}`, exact: true });
const results = (page: Page) => page.getByRole('region', { name: 'Sự kiện phù hợp', exact: true });
const cards = (page: Page) => results(page).locator('.event-card');
const calendar = (page: Page) => page.locator('.event-calendar');
type Hold = { promise: Promise<void>; release: () => void };
function deferred(): Hold {
  let release = () => {};
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

async function open(page: Page, extraEvents: ReturnType<typeof event>[] = []) {
  const inputEvents = [...events, ...extraEvents];
  const errors = watchConsole(page);
  const requests: string[] = [];
  const holds = new Map<string, Hold>();
  let denied = false;
  const traffic = await serve(page, rec, {
    'GET /clans/3/events': async (route, call) => {
      const from = call.query.get('from') ?? '';
      const to = call.query.get('to') ?? '9999';
      const type = call.query.get('type');
      const status = call.query.get('status');
      const size = Number(call.query.get('size') ?? 100);
      if (size === 100) {
        requests.push(`${from.slice(0, 7)}:${type ?? 'all'}`);
        const hold = holds.get(`${from.slice(0, 7)}:${type ?? 'all'}`);
        if (hold) await hold.promise;
        if (denied) {
          await route
            .fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') })
            .catch(() => {});
          return;
        }
      }
      const content = inputEvents.filter(
        (item) =>
          item.startTime < to &&
          item.endTime > from &&
          (!type || item.type === type) &&
          (!status || item.status === status),
      );
      await route
        .fulfill({
          json: envelope(200, {
            ...paged(content.slice(0, size), size),
            totalElements: content.length,
          }),
        })
        .catch(() => {});
    },
    ...Object.fromEntries(
      inputEvents.map((item) => [
        `GET /clans/3/events/${item.id}`,
        (route: Route) => route.fulfill({ json: envelope(200, item) }),
      ]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/events?month=2026-10');
  await expect(cards(page)).toHaveCount(3 + extraEvents.length);
  return { errors, requests, holds, traffic, deny: () => (denied = true) };
}

type MonthAnimation = { frames: { translate?: string; opacity?: string }[]; cancelled: boolean };
async function watchCalendarMotion(page: Page) {
  await page.addInitScript(() => {
    const calls: MonthAnimation[] = [];
    (window as unknown as { __calendarMotion: MonthAnimation[] }).__calendarMotion = calls;
    const native = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = native.call(this, frames, options);
      if (this.matches('.api-month-grid')) {
        const call: MonthAnimation = {
          frames: Array.isArray(frames)
            ? frames.map((frame) => ({
                ...(frame.translate === undefined ? {} : { translate: String(frame.translate) }),
                ...(frame.opacity === undefined ? {} : { opacity: String(frame.opacity) }),
              }))
            : [],
          cancelled: false,
        };
        calls.push(call);
        animation.addEventListener('cancel', () => (call.cancelled = true), { once: true });
      }
      return animation;
    };
  });
}
const animations = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __calendarMotion: MonthAnimation[] }).__calendarMotion,
  );

test('selecting a day shows only its events, preserves midnight boundaries and can return to the month', async ({
  page,
}) => {
  const { errors, traffic } = await open(page);
  await expect(calendar(page).locator('.event-calendar-day')).toHaveCount(42);
  await day(page, '10/10/2026').click();
  await expect(day(page, '10/10/2026')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    results(page).getByRole('heading', { name: 'Sự kiện ngày 10/10/2026' }),
  ).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await expect(results(page)).toContainText('Gặp mặt hai ngày');
  await expect(
    calendar(page).getByRole('button', { name: 'Xem 2 sự kiện ngày 10/10/2026', exact: true }),
  ).toBeVisible();
  await day(page, '11/10/2026').click();
  await expect(cards(page)).toHaveCount(1);
  await expect(results(page)).toContainText('Gặp mặt hai ngày');
  await day(page, '12/10/2026').click();
  await expect(cards(page)).toHaveCount(0);
  await expect(results(page)).toContainText(/Chưa có sự kiện/);
  await page.getByRole('button', { name: 'Xem cả tháng', exact: true }).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(calendar(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await expectNoSideScroll(page);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

test('calendar keyboard arrows and week boundaries move focus without selecting the day', async ({
  page,
}) => {
  const { errors } = await open(page);
  await day(page, '14/10/2026').focus();
  await page.keyboard.press('ArrowRight');
  await expect(day(page, '15/10/2026')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(day(page, '22/10/2026')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(day(page, '15/10/2026')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(day(page, '12/10/2026')).toBeFocused();
  await page.keyboard.press('End');
  await expect(day(page, '18/10/2026')).toBeFocused();
  await expect(calendar(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(day(page, '18/10/2026')).toBeInViewport();
  await page.keyboard.press('Space');
  await expect(day(page, '18/10/2026')).toHaveAttribute('aria-pressed', 'true');
  await expect(day(page, '18/10/2026')).toBeFocused();
  const type = page.getByRole('combobox', { name: 'Loại sự kiện' });
  await type.focus();
  await type.selectOption('MEMORIAL');
  await expect(type).toBeFocused();
  await expect(calendar(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('clearing a selected day returns focus to the results heading even when the same events remain', async ({
  page,
}) => {
  const { errors } = await open(page);
  await page.getByRole('combobox', { name: 'Loại sự kiện' }).selectOption('MEMORIAL');
  await expect(cards(page)).toHaveCount(1);
  await day(page, '20/10/2026').click();
  await expect(cards(page)).toHaveCount(1);
  const clear = page.getByRole('button', { name: 'Xem cả tháng', exact: true });
  await clear.focus();
  await page.keyboard.press('Enter');
  await expect(clear).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(results(page).getByRole('heading', { level: 2 })).toBeFocused();
  expect(errors).toEqual([]);
});

test('a crowded day keeps one preview and exposes every event without expanding the month frame', async ({
  page,
}) => {
  const extras = Array.from({ length: 5 }, (_, index) =>
    event(
      910 + index,
      `Sự kiện bổ sung ${index + 1}`,
      '2026-10-20T14:00:00',
      '2026-10-20T15:00:00',
    ),
  );
  const { errors } = await open(page, extras);
  const crowdedDay = calendar(page)
    .locator('.event-calendar-day')
    .filter({
      has: day(page, '20/10/2026'),
    });
  await expect(crowdedDay.locator('.event-calendar-link')).toHaveCount(1);
  const all = crowdedDay.getByRole('button', {
    name: 'Xem 6 sự kiện ngày 20/10/2026',
    exact: true,
  });
  await expect(all).toBeVisible();
  const height = await calendar(page).evaluate((element) => element.getBoundingClientRect().height);
  await all.click();
  await expect(cards(page)).toHaveCount(6);
  for (const extra of extras) await expect(results(page)).toContainText(extra.name);
  await page.getByRole('button', { name: 'Tháng sau', exact: true }).click();
  await expect(cards(page)).toHaveCount(1);
  expect(await calendar(page).evaluate((element) => element.getBoundingClientRect().height)).toBe(
    height,
  );
  expect(errors).toEqual([]);
});

test('a slow server filter clears stale event cards and selected day while preserving the filter focus', async ({
  page,
}) => {
  const { holds, requests, errors } = await open(page);
  await day(page, '10/10/2026').click();
  const hold = deferred();
  holds.set('2026-10:MEMORIAL', hold);
  const type = page.getByRole('combobox', { name: 'Loại sự kiện' });
  await type.focus();
  await type.selectOption('MEMORIAL');
  await expect.poll(() => requests.includes('2026-10:MEMORIAL')).toBe(true);
  await expect(cards(page)).toHaveCount(0);
  await expect(calendar(page).locator('.event-calendar-link')).toHaveCount(0);
  await expect(calendar(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(type).toBeFocused();
  await expect(results(page)).not.toContainText('Chưa có sự kiện phù hợp');
  hold.release();
  await expect(cards(page)).toHaveCount(1);
  await expect(results(page)).toContainText('Ngày giỗ cụ Lê Đình Phúc');
  await expect(type).toBeFocused();
  expect(errors).toEqual([]);
});

test('a slow month change keeps the calendar frame stable without relabeling old events as the new month', async ({
  page,
}) => {
  await watchCalendarMotion(page);
  const { requests, holds, errors } = await open(page);
  const height = await calendar(page).evaluate((element) => element.getBoundingClientRect().height);
  const hold = deferred();
  holds.set('2026-11:all', hold);
  const next = page.getByRole('button', { name: 'Tháng sau', exact: true });
  await next.click();
  await expect.poll(() => requests.includes('2026-11:all')).toBe(true);
  await expect(page.getByText('Đang tải lịch tháng 11/2026…', { exact: true })).toBeVisible();
  await expect(page.getByText('Họp gia đình đầu tháng', { exact: true })).toHaveCount(0);
  await expect(cards(page)).toHaveCount(0);
  await expect(next).toBeFocused();
  expect(await calendar(page).evaluate((element) => element.getBoundingClientRect().height)).toBe(
    height,
  );
  hold.release();
  await expect(cards(page)).toHaveCount(1);
  await expect(results(page)).toContainText('Hội ngộ tháng mười một');
  await expect(page.getByText('Đang tải lịch tháng 11/2026…', { exact: true })).toHaveCount(0);
  expect(await calendar(page).evaluate((element) => element.getBoundingClientRect().height)).toBe(
    height,
  );
  await expect.poll(async () => (await animations(page)).length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('rapid month changes discard a superseded response and keep the latest month interactive', async ({
  page,
}) => {
  await watchCalendarMotion(page);
  const { requests, holds, errors } = await open(page);
  const hold = deferred();
  holds.set('2026-11:all', hold);
  const next = page.getByRole('button', { name: 'Tháng sau', exact: true });
  await next.click();
  await expect.poll(() => requests.includes('2026-11:all')).toBe(true);
  await next.click();
  await expect(page).toHaveURL(/month=2026-12/);
  await expect(results(page)).toContainText('Gặp mặt cuối năm');
  hold.release();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Tháng 12 năm 2026' })).toBeVisible();
  await expect(results(page)).not.toContainText('Hội ngộ tháng mười một');
  await day(page, '15/12/2026').click();
  await expect(day(page, '15/12/2026')).toHaveAttribute('aria-pressed', 'true');
  await expect(results(page)).toContainText('Gặp mặt cuối năm');
  expect(errors).toEqual([]);
});

test('only a month change moves the calendar grid, in the direction of navigation', async ({
  page,
}) => {
  await watchCalendarMotion(page);
  const { errors } = await open(page);
  expect(await animations(page)).toEqual([]);
  await day(page, '20/10/2026').click();
  await page.getByRole('combobox', { name: 'Loại sự kiện' }).selectOption('MEMORIAL');
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Đặt lại bộ lọc', exact: true }).click();
  await expect(cards(page)).toHaveCount(3);
  expect(await animations(page), 'Filtering and selecting within a month do not replay it').toEqual(
    [],
  );
  await page.getByRole('button', { name: 'Tháng sau', exact: true }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect.poll(async () => (await animations(page)).length).toBe(1);
  expect((await animations(page))[0]!.frames[0]?.translate).toBe('18px 0');
  await page.getByRole('button', { name: 'Tháng trước', exact: true }).click();
  await expect(cards(page)).toHaveCount(3);
  await expect.poll(async () => (await animations(page)).length).toBe(2);
  expect((await animations(page))[1]!.frames[0]?.translate).toBe('-18px 0');
  expect(errors).toEqual([]);
});

test('a refused month read removes private events and the old selection, without an exit snapshot', async ({
  page,
}) => {
  const { deny, errors } = await open(page);
  await day(page, '10/10/2026').click();
  deny();
  await page.getByRole('button', { name: 'Tháng sau', exact: true }).click();
  await expect(calendar(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('Họp gia đình đầu tháng', { exact: true })).toHaveCount(0);
  await expect(page.locator('main')).toContainText(/chưa có quyền|quyền truy cập|không có quyền/i);
  expect(errors).toEqual([]);
});

test('changing clans clears the previous search, selected day and calendar while the new scope loads', async ({
  page,
}) => {
  const { errors } = await open(page);
  const hold = deferred();
  let newMonthRequested = false;
  await page.route('**/api/v1/clans/2**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/clans/2') {
      const catalog = (
        rec.reads['/clans?page=0&size=50']!.body as { data: { content: { id: number }[] } }
      ).data.content;
      return route.fulfill({
        json: envelope(
          200,
          catalog.find((clan) => clan.id === 2),
        ),
      });
    }
    if (url.pathname === '/api/v1/clans/2/events') {
      if (url.searchParams.get('size') === '100') {
        newMonthRequested = true;
        await hold.promise;
      }
      await route.fulfill({ json: envelope(200, paged([], 100)) }).catch(() => {});
      return;
    }
    if (url.pathname === '/api/v1/clans/2/members')
      return route.fulfill({ json: envelope(200, paged([])) });
    if (url.pathname === '/api/v1/clans/2/locations')
      return route.fulfill({ json: envelope(200, paged([], 100)) });
    return route.fallback();
  });
  await page.getByRole('textbox', { name: 'Tìm sự kiện', exact: true }).fill('Ngày giỗ');
  await day(page, '20/10/2026').click();
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Lê Đình/ }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần/ })
    .click();
  await expect.poll(() => newMonthRequested).toBe(true);
  await expect(page.getByRole('textbox', { name: 'Tìm sự kiện', exact: true })).toHaveValue('');
  await expect(calendar(page).getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('Ngày giỗ cụ Lê Đình Phúc', { exact: true })).toHaveCount(0);
  hold.release();
  await expect(results(page)).toContainText(/Chưa có sự kiện/);
  await expect(page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Trần/ })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const fallback of ['reduce', 'no-waapi'] as const) {
  test(`${fallback} keeps calendar navigation and day selection available without script motion`, async ({
    page,
  }) => {
    await watchCalendarMotion(page);
    if (fallback === 'reduce') await page.emulateMedia({ reducedMotion: 'reduce' });
    else
      await page.addInitScript(() => {
        Object.defineProperty(Element.prototype, 'animate', {
          value: undefined,
          configurable: true,
        });
      });
    const { errors } = await open(page);
    await page.getByRole('button', { name: 'Tháng sau', exact: true }).click();
    await expect(results(page)).toContainText('Hội ngộ tháng mười một');
    await day(page, '05/11/2026').click();
    await expect(day(page, '05/11/2026')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards(page)).toHaveCount(1);
    await page.getByRole('button', { name: 'Xem cả tháng', exact: true }).click();
    await expect(cards(page)).toHaveCount(1);
    expect(await animations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('demo calendar navigation with fictional API data', async ({ page }, testInfo) => {
  test.skip(!capturing, 'Opt-in capture can also run on the previous build.');
  const { errors } = await open(page);
  await page.screenshot({ path: testInfo.outputPath('calendar-october.png'), fullPage: true });
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Tháng sau', exact: true }).click();
  await expect(results(page)).toContainText('Hội ngộ tháng mười một');
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Tháng trước', exact: true }).click();
  await expect(cards(page)).toHaveCount(3);
  await page.waitForTimeout(700);
  // The baseline has no day button. Its navigation remains a valid before/after reference.
  if (await day(page, '10/10/2026').count()) {
    await day(page, '10/10/2026').click();
    await page.waitForTimeout(700);
    await page.screenshot({
      path: testInfo.outputPath('calendar-selected-day.png'),
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Xem cả tháng', exact: true }).click();
    await page.waitForTimeout(700);
  }
  expect(errors).toEqual([]);
});
