import { expect, test, type Page, type Route } from '@playwright/test';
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
  slowWrites,
  watchButton,
  type Call,
  type Handler,
} from '../support/stitch-replay';
import { expectVietnameseTime, fillDay } from '../support/date-time';

/**
 * Events on the Stitch screens (Sự kiện dòng họ, chi tiết, biểu mẫu, Thông báo). Reads of the
 * fictional demo clan are replayed (tests/fixtures/api-stitch/owner.json); every write is
 * answered by the test itself. Intercepted contracts only, not live backend evidence.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires isolated API mode, intercepted contracts not live backend evidence.',
);

type ServerEvent = Record<string, unknown> & { id: number; version: number; status: string };
type Place = { id: number; name: string; [key: string]: unknown };
const rec = recording('owner');
const data = <T>(key: string) => (rec.reads[key]!.body as { data: T }).data;
const recordedEvent = data<ServerEvent>('/clans/3/events/1');
const recordedPlaces = data<{ content: Place[] }>('/clans/3/locations?page=0&size=100').content;
const goongStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e4efde' } }],
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
});

/** One event the test owns: its detail, pictures and reminders, as the server would answer. */
function eventServer(initial: ServerEvent) {
  const state = { event: initial };
  const prefix = `/clans/3/events/${initial.id}`;
  const handlers: Record<string, Handler> = {
    [`GET ${prefix}`]: (route) => route.fulfill({ json: envelope(200, state.event) }),
    [`GET ${prefix}/media`]: answer(200, paged([], 12)),
    [`GET ${prefix}/notification-rules`]: answer(200, []),
  };
  return { state, handlers };
}

test('event directions fall back to the address when the place has no coordinates', async ({
  page,
}) => {
  const place = {
    ...recordedPlaces[0]!,
    name: 'Nhà thờ họ mẫu',
    address: 'Số 10 & 12, phố Huế',
    commune: null,
    district: null,
    province: 'Hà Nội',
    latitude: null,
    longitude: null,
  };
  const event = eventServer({ ...recordedEvent, locationId: place.id });
  const traffic = await serve(page, rec, {
    ...event.handlers,
    'GET /clans/3/locations': answer(200, paged([place], 100)),
  });
  await signIn(page, rec);
  await go(page, `/events/${recordedEvent.id}`);
  await expect(page.getByText('Địa điểm chưa có tọa độ', { exact: false })).toBeVisible();
  const directions = page.getByRole('link', { name: 'Mở trong Google Maps' });
  await expect(directions).toBeVisible();
  await page
    .context()
    .route('https://www.google.com/maps/dir/**', (route) =>
      route.fulfill({ body: 'Directions fixture' }),
    );
  const [maps] = await Promise.all([page.waitForEvent('popup'), directions.click()]);
  await expect(maps.getByText('Directions fixture')).toBeVisible();
  const url = new URL(maps.url());
  expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    api: '1',
    destination: 'Nhà thờ họ mẫu, Số 10 & 12, phố Huế, Hà Nội',
    dir_action: 'navigate',
  });
  expect(traffic.misses).toEqual([]);
});

test('without a Maptiles key the event shows no map placeholder, only directions', async ({
  page,
}) => {
  test.skip(!!process.env.VITE_GOONG_MAPTILES_KEY, 'Only meaningful when no Maptiles key is set.');
  const place = { ...recordedPlaces[0]!, latitude: 21.028, longitude: 105.83991 };
  const event = eventServer({ ...recordedEvent, locationId: place.id });
  const traffic = await serve(page, rec, {
    ...event.handlers,
    'GET /clans/3/locations': answer(200, paged([place], 100)),
  });
  await signIn(page, rec);
  await go(page, `/events/${recordedEvent.id}`);
  await expect(page.getByRole('link', { name: 'Mở trong Google Maps' })).toBeVisible();
  // A demo machine without the key must not announce an unconfigured feature.
  await expect(page.getByText(/chưa được cấu hình/)).toHaveCount(0);
  await expect(page.locator('.event-map-note')).toHaveCount(0);
  expect(traffic.misses).toEqual([]);
});

test('the embedded Goong map recovers from a denied style request on retry', async ({
  page,
}, testInfo) => {
  test.skip(!process.env.VITE_GOONG_MAPTILES_KEY, 'Set a fixture Maptiles key for this map test.');
  await page.setViewportSize({ width: 1280, height: 720 });
  const place = { ...recordedPlaces[0]!, latitude: 21.028, longitude: 105.83991 };
  const event = eventServer({ ...recordedEvent, locationId: place.id });
  const traffic = await serve(page, rec, {
    ...event.handlers,
    'GET /clans/3/locations': answer(200, paged([place], 100)),
  });
  let styleRequests = 0;
  await page.route('https://tiles.goong.io/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/assets/goong_map_web.json') return route.abort();
    expect(url.searchParams.has('api_key')).toBe(true);
    styleRequests += 1;
    return route.fulfill({
      status: styleRequests === 1 ? 403 : 200,
      headers: { 'access-control-allow-origin': '*' },
      json: goongStyle,
    });
  });
  await signIn(page, rec);
  await go(page, `/events/${recordedEvent.id}`);
  const map = page.getByRole('region', { name: `Bản đồ Goong: ${place.name}` });
  await expect(map.getByRole('status')).toHaveText('Chưa tải được bản đồ Goong.');
  await map.getByRole('button', { name: 'Tải lại bản đồ' }).click();
  await expect(map.getByRole('button', { name: 'Phóng to' })).toBeVisible();
  await expect(map.getByRole('status')).toHaveCount(0);
  await expect(map.locator('.mapboxgl-marker')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Mở trong Google Maps' })).toHaveAttribute(
    'href',
    'https://www.google.com/maps/dir/?api=1&destination=21.028%2C105.83991&dir_action=navigate',
  );
  await expectNoSideScroll(page);
  await map.screenshot({ path: testInfo.outputPath('embedded-map-1280.png') });
  expect(styleRequests).toBe(2);
  expect(traffic.misses).toEqual([]);
});

test('a new clan place previews a selected Goong pin before saving its coordinates', async ({
  page,
}, testInfo) => {
  test.skip(!process.env.VITE_GOONG_MAPTILES_KEY, 'Set a fixture Maptiles key for this map test.');
  await page.setViewportSize({ width: 1280, height: 720 });
  const place = {
    placeId: 'temple-fixture',
    name: 'Nhà thờ họ mẫu',
    formattedAddress: 'Địa chỉ mẫu, Hà Nội',
    province: 'Hà Nội',
    latitude: 21.028,
    longitude: 105.83991,
  };
  const writes: Call[] = [];
  const traffic = await serve(page, rec, {
    'GET /maps/places/autocomplete': answer(200, [
      { placeId: place.placeId, mainText: place.name, secondaryText: place.province },
    ]),
    'GET /maps/places/detail': answer(200, place),
    'POST /clans/3/locations': async (route, call) => {
      writes.push(call);
      await route.fulfill({
        status: 201,
        json: envelope(201, { ...(call.body as object), id: 5, clanId: 3 }),
      });
    },
  });
  await page.route('https://tiles.goong.io/**', (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: goongStyle }),
  );
  await signIn(page, rec);
  await go(page, '/events');
  await page.getByRole('button', { name: 'Địa điểm', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm địa điểm', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Thêm địa điểm' });
  const map = form.getByRole('region', { name: /^Bản đồ Goong/ });
  await expect(map.getByRole('button', { name: 'Phóng to' })).toBeVisible();
  await expect(map.locator('.mapboxgl-marker')).toHaveCount(0);
  const search = form.getByRole('combobox', { name: 'Tìm trên bản đồ (không bắt buộc)' });
  const pickPlace = async () => {
    await search.fill('Nhà thờ họ');
    await form.getByRole('option', { name: /Nhà thờ họ mẫu/ }).click();
    await expect(map.locator('.mapboxgl-marker')).toBeVisible();
    await expect(map.getByRole('button', { name: 'Phóng to' })).toBeVisible();
  };
  await pickPlace();
  await expect(form.getByLabel('Địa chỉ', { exact: true })).toHaveValue(place.formattedAddress);
  await form.getByRole('button', { name: 'Bỏ ghim' }).click();
  await expect(map.locator('.mapboxgl-marker')).toHaveCount(0);
  await pickPlace();
  await expectNoSideScroll(page);
  await form.screenshot({ path: testInfo.outputPath('add-place-map-1280.png') });
  await form.getByRole('button', { name: 'Thêm địa điểm', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Địa điểm của dòng họ' })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]?.body).toMatchObject({
    name: place.name,
    address: place.formattedAddress,
    latitude: place.latitude,
    longitude: place.longitude,
  });
  expect(traffic.misses).toEqual([]);
});

/** Cancel/delete wait under “⋯” beside the edit button; Esc closes the list and keeps focus there. */
async function expectUnderMore(page: Page, action: string) {
  const more = page.getByRole('button', { name: 'Thao tác khác' });
  await more.click();
  await expect(page.getByRole('button', { name: action, exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: action, exact: true })).toBeHidden();
  await expect(more).toBeFocused();
}

test('the owner assigns a memorial coordinator and can clear the assignment without changing its creator', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const coordinatorId = 700;
  const server = eventServer({
    id: 88,
    clanId: 3,
    organizerId: rec.meta.user.id,
    name: 'Giỗ thử phân công',
    type: 'MEMORIAL',
    status: 'DRAFT',
    version: 0,
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const bodies: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    ...server.handlers,
    'GET /clans/3/events/responsible-candidates': answer(
      200,
      paged([
        { userId: rec.meta.user.id, fullName: 'Chủ dòng họ' },
        { userId: coordinatorId, fullName: 'Nguyễn Văn Phụ Trách' },
      ]),
    ),
    'POST /clans/3/events': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      server.state.event = {
        ...server.state.event,
        ...(call.body as object),
        responsibleName: 'Nguyễn Văn Phụ Trách',
      };
      await route.fulfill({ status: 201, json: envelope(201, server.state.event) });
    },
    'PATCH /clans/3/events/88': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      server.state.event = {
        ...server.state.event,
        ...(call.body as object),
        version: 1,
        responsibleName: null,
      };
      await route.fulfill({ json: envelope(200, server.state.event) });
    },
  });
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Giỗ thử phân công');
  await page
    .getByRole('combobox', { name: 'Người phụ trách tổ chức giỗ', exact: true })
    .selectOption(String(coordinatorId));
  await expect(page.getByLabel('Người được giỗ (người đã mất)', { exact: true })).toBeVisible();
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('responsibility-form-1280.png') });
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/88\?saved=1$/);
  await expect(page.locator('.event-information-grid')).toContainText('Nguyễn Văn Phụ Trách');
  expect(bodies[0]?.responsibleUserId).toBe(coordinatorId);
  expect(server.state.event.organizerId).toBe(rec.meta.user.id);
  await page.screenshot({ path: testInfo.outputPath('responsibility-detail-1280.png') });
  await go(page, '/events/88/edit');
  await expect(
    page.getByRole('combobox', { name: 'Người phụ trách tổ chức giỗ', exact: true }),
  ).toHaveValue(String(coordinatorId));
  await page
    .getByRole('combobox', { name: 'Người phụ trách tổ chức giỗ', exact: true })
    .selectOption('');
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/88\?saved=1$/);
  await expect(page.locator('.event-information-grid')).toContainText('Chưa phân công');
  expect(bodies[1]).toMatchObject({ expectedVersion: 0, responsibleUserId: null });
  expect(traffic.unauthorized).toEqual([]);
});

test('a new event keeps Vietnam wall-clock times and is published only after confirming', async ({
  page,
}) => {
  const created: ServerEvent = {
    id: 20,
    clanId: 3,
    organizerId: rec.meta.user.id,
    status: 'DRAFT',
    version: 0,
    timeZone: 'Asia/Ho_Chi_Minh',
  };
  const server = eventServer(created);
  const bodies: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    ...server.handlers,
    'POST /clans/3/events': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      server.state.event = { ...created, ...(call.body as object) };
      await route.fulfill({ status: 201, json: envelope(201, server.state.event) });
    },
    'POST /clans/3/events/20/publish': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      server.state.event = { ...server.state.event, status: 'PUBLISHED', version: 1 };
      await route.fulfill({ json: envelope(200, server.state.event) });
    },
  });
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Ngày sum họp mới');
  // The label also reads out the chosen type, so match its start.
  await page.getByLabel(/^Loại sự kiện \*/).selectOption('CLAN_MEETING');
  // P1-10: the day is typed dd/mm/yyyy and the time picked in 24 giờ, every 15 minutes.
  await expect(page.getByLabel('Ngày bắt đầu: ngày', { exact: true })).toHaveAttribute(
    'placeholder',
    'dd',
  );
  await expect(page.getByLabel('Ngày bắt đầu: tháng', { exact: true })).toHaveAttribute(
    'placeholder',
    'mm',
  );
  await fillDay(page, 'Ngày bắt đầu', '2027-01-30');
  await expectVietnameseTime(page.getByLabel('Giờ bắt đầu', { exact: true }));
  await page.getByLabel('Giờ bắt đầu', { exact: true }).selectOption('10:00');
  await page.getByLabel('Giờ kết thúc', { exact: true }).selectOption('11:00');
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/20\?saved=1$/);
  await expect(page.getByRole('heading', { name: 'Ngày sum họp mới', level: 1 })).toBeVisible();
  await expect(page.getByText('Đã lưu sự kiện.')).toBeVisible();
  expect(bodies[0]).toMatchObject({
    name: 'Ngày sum họp mới',
    type: 'CLAN_MEETING',
    startTime: '2027-01-30T10:00:00',
    endTime: '2027-01-30T11:00:00',
  });
  expect(bodies[0]).not.toHaveProperty('attendeeCount');
  await expect(page.getByText(/Bản nháp chưa công bố/)).toBeVisible();
  // Publishing asks first; leaving the question sends nothing.
  await page.getByRole('button', { name: 'Công bố sự kiện' }).click();
  const confirm = page.getByRole('dialog', { name: 'Công bố sự kiện?' });
  await confirm.getByRole('button', { name: 'Để sau' }).click();
  expect(bodies).toHaveLength(1);
  await page.getByRole('button', { name: 'Công bố sự kiện' }).click();
  await confirm.getByRole('button', { name: 'Công bố', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Công bố sự kiện' })).toHaveCount(0);
  await expectUnderMore(page, 'Hủy sự kiện');
  await expect(page.getByText(/Bản nháp chưa công bố/)).toHaveCount(0);
  await expect(page.locator('.event-information-status')).toHaveText('Sắp diễn ra');
  // Publishing says so; the note of the earlier save goes away with its address mark.
  await expect(page.getByRole('status').filter({ hasText: 'Đã công bố sự kiện.' })).toBeVisible();
  await expect(page.getByText('Đã lưu sự kiện.')).toHaveCount(0);
  await expect(page).toHaveURL(/\/events\/20$/);
  expect(bodies[1]).toEqual({ expectedVersion: 0 });
  await expectPlainWords(page, 'published event');
  await expectNoSideScroll(page);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/events',
    'POST /clans/3/events/20/publish',
  ]);
  expect(traffic.misses).toEqual([]);
});

test('create and publish keeps the saved draft when only publishing is refused, so a retry adds no second event', async ({
  page,
}) => {
  const created: ServerEvent = {
    id: 21,
    clanId: 3,
    organizerId: rec.meta.user.id,
    status: 'DRAFT',
    version: 0,
    timeZone: 'Asia/Ho_Chi_Minh',
  };
  const server = eventServer(created);
  const bodies: Record<string, unknown>[] = [];
  let publishes = 0;
  const traffic = await serve(page, rec, {
    ...server.handlers,
    'POST /clans/3/events': async (route, call) => {
      server.state.event = { ...created, ...(call.body as object) };
      await route.fulfill({ status: 201, json: envelope(201, server.state.event) });
    },
    'PATCH /clans/3/events/21': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      const changes = { ...(call.body as Record<string, unknown>) };
      delete changes.expectedVersion;
      server.state.event = { ...server.state.event, ...changes, version: 1 };
      await route.fulfill({ json: envelope(200, server.state.event) });
    },
    'POST /clans/3/events/21/publish': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      publishes += 1;
      // The first time, the chosen place is kept private, so the draft cannot be published.
      if (publishes === 1)
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'EVENT_REFERENCE_NOT_SHAREABLE'),
        });
      server.state.event = { ...server.state.event, status: 'PUBLISHED', version: 2 };
      await route.fulfill({ json: envelope(200, server.state.event) });
    },
  });
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Họp mặt cuối năm');
  await page.getByLabel(/^Loại sự kiện \*/).selectOption('CLAN_MEETING');
  await fillDay(page, 'Ngày bắt đầu', '2027-01-30');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).selectOption('09:00');
  await page.getByRole('combobox', { name: 'Địa điểm', exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.locator('.event-form-page [role="alert"]')).toHaveText(
    'Đã lưu bản nháp nhưng chưa công bố được. Hồ sơ hoặc địa điểm đã chọn đang ở chế độ riêng tư nên không thể gắn vào sự kiện đã công bố.',
  );
  await expect(page).toHaveURL(/\/events\/new$/);
  await expect(page.getByText('Đây là bản nháp — thành viên chưa thấy sự kiện')).toBeVisible();
  await expect(page.getByLabel('Tên sự kiện *', { exact: true })).toHaveValue('Họp mặt cuối năm');
  // Choose another place and try again: the saved draft is updated and published.
  await page.getByRole('combobox', { name: 'Địa điểm', exact: true }).selectOption({ index: 2 });
  await page.getByRole('button', { name: 'Lưu và công bố', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/21\?saved=1$/);
  // V6-6: the note says the event is now published, not only "saved".
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu sự kiện.' })).toContainText(
    'đang công bố',
  );
  await expect(page.getByRole('button', { name: 'Công bố sự kiện' })).toHaveCount(0);
  await expectUnderMore(page, 'Hủy sự kiện');
  expect(bodies[0]).toEqual({ expectedVersion: 0 });
  expect(bodies[1]).toMatchObject({ expectedVersion: 0, name: 'Họp mặt cuối năm' });
  expect(bodies[2]).toEqual({ expectedVersion: 1 });
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/events',
    'POST /clans/3/events/21/publish',
    'PATCH /clans/3/events/21',
    'POST /clans/3/events/21/publish',
  ]);
  expect(traffic.misses).toEqual([]);
});

test('a double click on “Tạo và công bố” creates one event; the button stays locked until the page changes (round 7, P0-1)', async ({
  page,
}) => {
  const created: ServerEvent = {
    id: 22,
    clanId: 3,
    organizerId: rec.meta.user.id,
    status: 'DRAFT',
    version: 0,
    timeZone: 'Asia/Ho_Chi_Minh',
  };
  const server = eventServer(created);
  const traffic = await serve(page, rec, {
    ...server.handlers,
    'POST /clans/3/events': async (route, call) => {
      server.state.event = { ...created, ...(call.body as object) };
      await route.fulfill({ status: 201, json: envelope(201, server.state.event) });
    },
    'POST /clans/3/events/22/publish': async (route) => {
      server.state.event = { ...server.state.event, status: 'PUBLISHED', version: 1 };
      await route.fulfill({ json: envelope(200, server.state.event) });
    },
  });
  await slowWrites(page, '**/api/v1/clans/3/events**', 30);
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Họp mặt cuối năm');
  await page.getByLabel(/^Loại sự kiện \*/).selectOption('CLAN_MEETING');
  await fillDay(page, 'Ngày bắt đầu', '2027-01-30');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).selectOption('09:00');
  const labels = await watchButton(page, /^(Tạo và công bố|Đang lưu…)$/);
  const publish = page.getByRole('button', { name: /^(Tạo và công bố|Đang lưu…)$/ });
  await publish.click();
  // The second press of a real double click, about 100 ms later.
  await page.waitForTimeout(100);
  await publish.click({ force: true, timeout: 500 }).catch(() => {});
  await expect(page).toHaveURL(/\/events\/22\?saved=1$/);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/events',
    'POST /clans/3/events/22/publish',
  ]);
  await expect.poll(labels).toEqual(['Tạo và công bố', 'Đang lưu…', 'không còn']);
});

test('an edit refused as stale keeps the typed text, shows what changed and saves only after a choice', async ({
  page,
}) => {
  const server = eventServer(recordedEvent);
  const patches: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    ...server.handlers,
    'PATCH /clans/3/events/1': async (route, call) => {
      const body = call.body as Record<string, unknown>;
      patches.push(body);
      if (patches.length === 1)
        // Another administrator rewrote the programme a moment before this save.
        server.state.event = {
          ...recordedEvent,
          description: 'Lễ dâng hương lúc 8 giờ, họp họ sau lễ.',
          version: recordedEvent.version + 1,
        };
      if (body.expectedVersion !== server.state.event.version)
        return route.fulfill({ status: 409, json: envelope(409, null, 'EVENT_VERSION_CONFLICT') });
      const input = { ...body };
      delete input.expectedVersion;
      server.state.event = {
        ...server.state.event,
        ...input,
        version: server.state.event.version + 1,
      };
      return route.fulfill({ json: envelope(200, server.state.event) });
    },
  });
  await signIn(page, rec);
  await go(page, '/events/1/edit');
  const name = page.getByLabel('Tên sự kiện *', { exact: true });
  await name.fill('Nội dung cần đối chiếu');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.locator('.event-form-page [role="alert"]')).toContainText(
    'vừa được cập nhật ở nơi khác',
  );
  await expect(name).toHaveValue('Nội dung cần đối chiếu');
  await expect(page.getByText('Đã lưu sự kiện.')).toHaveCount(0);
  const panel = page.locator('.api-changed-elsewhere');
  await expect(panel).toContainText('Người khác vừa đổi nội dung');
  // Nothing is resent with the newer number until the owner decides.
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeDisabled();
  expect(patches).toHaveLength(1);
  expect(patches[0]).toMatchObject({
    expectedVersion: recordedEvent.version,
    name: 'Nội dung cần đối chiếu',
  });
  await expectPlainWords(page, 'stale event edit');
  await panel.getByRole('button', { name: 'Gộp vào bản mới nhất' }).click();
  await expect(name).toHaveValue('Nội dung cần đối chiếu');
  await expect(page.getByRole('textbox', { name: 'Nội dung', exact: true })).toHaveValue(
    'Lễ dâng hương lúc 8 giờ, họp họ sau lễ.',
  );
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/1\?saved=1$/);
  expect(patches).toHaveLength(2);
  expect(patches[1]).toMatchObject({
    expectedVersion: recordedEvent.version + 1,
    name: 'Nội dung cần đối chiếu',
    description: 'Lễ dâng hương lúc 8 giờ, họp họ sau lễ.',
    startTime: recordedEvent.startTime,
    locationId: recordedEvent.locationId,
  });
  expect(traffic.misses).toEqual([]);
});

test('the owner adds, renames and removes a clan place; a place in use is kept', async ({
  page,
}) => {
  let places = [...recordedPlaces];
  const writes: Call[] = [];
  const list: Handler = (route) => route.fulfill({ json: envelope(200, paged(places, 100)) });
  const traffic = await serve(page, rec, {
    'GET /clans/3/locations': list,
    'POST /clans/3/locations': async (route, call) => {
      writes.push(call);
      const place: Place = { ...(call.body as Place), id: 5, clanId: 3 };
      places = [place, ...places];
      await route.fulfill({ status: 201, json: envelope(201, place) });
    },
    'PATCH /clans/3/locations/5': async (route, call) => {
      writes.push(call);
      places = places.map((item) => (item.id === 5 ? { ...item, ...(call.body as object) } : item));
      await route.fulfill({
        json: envelope(
          200,
          places.find((item) => item.id === 5),
        ),
      });
    },
    'DELETE /clans/3/locations/5': async (route, call) => {
      writes.push(call);
      places = places.filter((item) => item.id !== 5);
      await route.fulfill({ status: 204 });
    },
    'DELETE /clans/3/locations/1': async (route, call) => {
      writes.push(call);
      await route.fulfill({ status: 409, json: envelope(409, null, 'LOCATION_IN_USE') });
    },
  });
  await signIn(page, rec);
  await go(page, '/events');
  await page.getByRole('button', { name: 'Địa điểm', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Địa điểm của dòng họ' });
  await expect(sheet.getByRole('heading', { name: 'Nhà thờ họ Lê Đình' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Thêm địa điểm' }).click();
  const form = page.getByRole('dialog', { name: 'Thêm địa điểm' });
  await form.getByLabel('Tên địa điểm *').fill('Nhà thờ họ mới');
  await form.getByLabel('Địa chỉ', { exact: true }).fill('Địa chỉ kiểm thử');
  await form.getByLabel('Tỉnh/thành').fill('Hà Tĩnh');
  await form.getByRole('button', { name: 'Thêm địa điểm', exact: true }).click();
  await expect(sheet.getByRole('status')).toContainText('Đã thêm “Nhà thờ họ mới”');
  await expect(sheet.getByRole('heading', { name: 'Nhà thờ họ mới' })).toBeVisible();
  expect(writes[0]!.body).toEqual({
    name: 'Nhà thờ họ mới',
    locationType: 'CLAN_TEMPLE',
    visibility: 'MEMBERS_ONLY',
    address: 'Địa chỉ kiểm thử',
    commune: null,
    district: null,
    province: 'Hà Tĩnh',
    description: null,
    latitude: null,
    longitude: null,
  });
  await sheet.getByRole('button', { name: 'Sửa Nhà thờ họ mới' }).click();
  const edit = page.getByRole('dialog', { name: 'Sửa địa điểm' });
  await expect(edit.getByLabel('Địa chỉ', { exact: true })).toHaveValue('Địa chỉ kiểm thử');
  await edit.getByLabel('Tên địa điểm *').fill('Nhà thờ họ đã sửa');
  await edit.getByRole('button', { name: 'Lưu địa điểm' }).click();
  await expect(sheet.getByRole('heading', { name: 'Nhà thờ họ đã sửa' })).toBeVisible();
  // Places carry no version: the rename is a plain partial update.
  expect(writes[1]!.method).toBe('PATCH');
  expect(writes[1]!.body).not.toHaveProperty('expectedVersion');
  expect(writes[1]!.body).toMatchObject({ name: 'Nhà thờ họ đã sửa', address: 'Địa chỉ kiểm thử' });
  await sheet.getByRole('button', { name: 'Xóa Nhà thờ họ đã sửa' }).click();
  await sheet.getByRole('button', { name: 'Xóa địa điểm' }).click();
  await expect(sheet.getByRole('heading', { name: 'Nhà thờ họ đã sửa' })).toHaveCount(0);
  await expect(sheet.getByRole('status')).toContainText('Đã xóa “Nhà thờ họ đã sửa”');
  // The temple hosts the anniversary: the server refuses and the place stays.
  await sheet.getByRole('button', { name: 'Xóa Nhà thờ họ Lê Đình' }).click();
  await sheet.getByRole('button', { name: 'Xóa địa điểm' }).click();
  await expect(sheet.getByRole('alert')).toContainText('đang được dùng cho sự kiện');
  await expect(sheet.getByRole('heading', { name: 'Nhà thờ họ Lê Đình' })).toBeVisible();
  await expectPlainWords(page, 'places sheet');
  await sheet.getByRole('button', { name: 'Đã hiểu' }).click();
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(sheet).toHaveCount(0);
  expect(writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/locations',
    'PATCH /clans/3/locations/5',
    'DELETE /clans/3/locations/5',
    'DELETE /clans/3/locations/1',
  ]);
  expect(traffic.misses).toEqual([]);
});

test('reminders stay one inbox for every clan; one is marked read and the in-app choice is saved', async ({
  page,
}) => {
  let read = false;
  const reads: Call[] = [];
  const traffic = await serve(page, rec, {
    'GET /notifications/inbox': (route, call) => {
      reads.push(call);
      return route.fulfill({
        json: envelope(200, {
          unreadCount: read ? 0 : 1,
          ...paged(
            [
              {
                id: 80,
                sourceId: 80,
                category: 'EVENT',
                clanId: 3,
                clanName: rec.meta.clan,
                referenceType: 'EVENT',
                referenceId: 1,
                kind: 'MEMORIAL',
                title: 'Giỗ cụ Lê Đình Thuận',
                status: read ? 'READ' : 'SENT',
                createdAt: '2026-10-21T19:00:00',
              },
            ],
            20,
          ),
        }),
      });
    },
    'POST /notifications/inbox/80/read': async (route, call) => {
      expect(call.body).toBeNull();
      read = true;
      await route.fulfill({ status: 204 });
    },
    'PUT /notifications/preferences/MEMORIAL': async (route, call) => {
      await route.fulfill({
        json: envelope(200, { eventType: 'MEMORIAL', ...(call.body as object) }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/notifications');
  const item = page.locator('.notification-item').filter({ hasText: 'Giỗ cụ Lê Đình Thuận' });
  await expect(item.getByText('Chưa đọc')).toBeVisible();
  await item.getByRole('button', { name: 'Đánh dấu đã đọc' }).click();
  await expect(page.getByText('Đã đánh dấu đã đọc.')).toBeVisible();
  await expect(item.getByText('Chưa đọc')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cài đặt nhắc lịch', exact: true }).click();
  await page.getByRole('switch', { name: /Ngày giỗ/ }).uncheck();
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
  await expect(page.getByText('Đã lưu cài đặt thông báo.')).toBeVisible();
  const writes = traffic.writes.map((call) => ({ path: call.path, body: call.body }));
  expect(writes).toEqual([
    { path: '/notifications/inbox/80/read', body: null },
    { path: '/notifications/preferences/MEMORIAL', body: { channel: 'IN_APP', enabled: false } },
  ]);
  // The inbox is the account's, never narrowed to the clan on screen.
  expect(reads.length).toBeGreaterThan(1);
  expect(reads.every((call) => !call.query.has('clanId'))).toBe(true);
  await expectPlainWords(page, 'notifications');
  expect(traffic.misses).toEqual([]);
});

test('a picture cannot be added while private storage is not set up, and nothing pretends it was', async ({
  page,
}) => {
  const storage: string[] = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, async (route: Route) => {
    storage.push(route.request().url());
    await route.abort();
  });
  const traffic = await serve(page, rec, {
    // The real answer while the private picture store is not configured.
    'POST /clans/3/events/1/media/uploads': answer(503, null, 'SERVICE_UNAVAILABLE'),
  });
  await signIn(page, rec);
  await go(page, '/events/1');
  await page.locator('.event-materials-section input[type="file"]').setInputFiles({
    name: 'le-gio.png',
    mimeType: 'image/png',
    buffer: Buffer.from('fictional-image'),
  });
  await expect(page.getByText('Kho ảnh riêng của dòng họ tạm thời chưa sẵn sàng')).toBeVisible();
  expect(traffic.writes.map((call) => call.path)).toEqual(['/clans/3/events/1/media/uploads']);
  expect(traffic.writes[0]!.body).toMatchObject({
    contentType: 'image/png',
    expectedVersion: recordedEvent.version,
  });
  expect(traffic.calls.some((call) => call.path.endsWith('/finalize'))).toBe(false);
  expect(storage).toEqual([]);
  await expect(page.locator('.api-media-grid figure')).toHaveCount(0);
  await expectPlainWords(page, 'storage closed');
  expect(traffic.misses).toEqual([]);
});

test('an anniversary draft uses the server preview and its tree and profile numbers', async ({
  page,
}) => {
  const created: ServerEvent = {
    id: 21,
    clanId: 3,
    organizerId: rec.meta.user.id,
    name: 'Giỗ Lê Đình Thuận',
    type: 'MEMORIAL',
    status: 'DRAFT',
    startTime: '2027-03-22T08:00:00',
    endTime: null,
    relatedMemberId: 7,
    version: 0,
    timeZone: 'Asia/Ho_Chi_Minh',
  };
  const server = eventServer(created);
  const generated: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    ...server.handlers,
    'GET /clans/3/members/7/anniversaries?year=2027': answer(200, {
      memberId: 7,
      year: 2027,
      treeVersion: 40,
      memberVersion: 0,
      status: 'READY',
      reason: 'READY',
      occurrences: [{ solarDate: '2027-03-22', leapMonth: false, dayAdjusted: false }],
    }),
    'POST /clans/3/members/7/anniversaries': async (route, call) => {
      generated.push(call.body as Record<string, unknown>);
      await route.fulfill({ status: 201, json: envelope(201, [created]) });
    },
  });
  await signIn(page, rec);
  await go(page, '/events/new');
  const person = page.getByRole('combobox', { name: 'Người được giỗ (người đã mất)' });
  await person.click();
  await person.fill('Lê Đình Thuận');
  await page.getByRole('option', { name: /Lê Đình Thuận/ }).click();
  await expect(page.getByText('Ngày giỗ của Lê Đình Thuận')).toBeVisible();
  await page.getByRole('radio', { name: 'Năm 2027' }).click();
  await expect(page.locator('.api-anniversary-dates')).toContainText('22/03/2027');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).selectOption('08:00');
  await page.getByRole('button', { name: 'Tạo nhanh bản nháp giỗ năm 2027 lúc 08:00' }).click();
  await expect(page).toHaveURL(/\/events\/21\?saved=1$/);
  expect(generated).toEqual([
    {
      year: 2027,
      name: 'Giỗ Lê Đình Thuận',
      time: '08:00:00',
      expectedTreeVersion: 40,
      expectedMemberVersion: 0,
    },
  ]);
  await expect(page.getByRole('heading', { name: 'Giỗ Lê Đình Thuận', level: 1 })).toBeVisible();
  // Whose giỗ it is, kept apart from who organizes it (mentor's note, 11/11).
  const honoree = page.locator('.event-honoree-card');
  await expect(honoree.locator('.event-honoree strong')).toHaveText('Lê Đình Thuận');
  await expect(honoree.locator('.event-honoree')).toContainText('Đời thứ');
  await expect(honoree.getByRole('link', { name: 'Xem trên cây' })).toHaveAttribute(
    'href',
    '/tree?focus=7',
  );
  const organizer = page.locator('.event-organizer-card');
  await expect(organizer.locator('strong').first()).toHaveText('Bạn');
  await expect(organizer).toContainText('Phụ trách tổ chức giỗ: Chưa phân công');
  await expect(organizer).not.toContainText('đang hoàn thiện');
  await expectPlainWords(page, 'memorial detail');
  expect(traffic.misses).toEqual([]);
});

test('a giỗ is only for someone who has died: a living person is refused before saving', async ({
  page,
}) => {
  const traffic = await serve(page, rec, {});
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Giỗ thử');
  const person = page.getByRole('combobox', { name: 'Người được giỗ (người đã mất)' });
  await person.click();
  await person.fill('Nguyễn Thị Mai');
  await page.getByRole('option', { name: /Nguyễn Thị Mai/ }).click();
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Nguyễn Thị Mai đang được ghi là còn sống. Người được giỗ cần là người đã mất',
  );
  await expect(person).toBeFocused();
  expect(traffic.writes).toEqual([]);
});

test('publishing refuses missing honoree, past dates, and missing start time (N4)', async ({
  page,
}) => {
  const traffic = await serve(page, rec, {});
  await signIn(page, rec);
  await go(page, '/events/new');
  const name = page.getByRole('textbox', { name: /^Tên sự kiện/ });
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(name).toBeFocused();
  await name.fill('Giỗ thử nghiệm');
  await fillDay(page, 'Ngày bắt đầu', '2001-01-01');
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Hãy chọn người được giỗ');

  const person = page.getByRole('combobox', { name: 'Người được giỗ (người đã mất)' });
  await expect(person).toBeFocused();
  await person.click();
  await person.fill('Lê Đình Thuận');
  await page.getByRole('option', { name: /Lê Đình Thuận/ }).click();
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không thể công bố sự kiện có ngày đã qua');
  await expect(page.getByLabel('Ngày bắt đầu: ngày', { exact: true })).toBeFocused();

  await fillDay(page, 'Ngày bắt đầu', '2027-05-01');
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Cần chọn giờ bắt đầu trước khi công bố.');
  await expect(page.getByLabel('Giờ bắt đầu', { exact: true })).toBeFocused();
  expect(traffic.writes).toEqual([]);
});

test('an incomplete day or new place name is focused and never sent', async ({ page }) => {
  const traffic = await serve(page, rec, {});
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Họp họ thử');
  const start = page.getByLabel('Ngày bắt đầu: ngày', { exact: true });
  await start.fill('7');
  const save = page.getByRole('button', { name: 'Lưu nháp', exact: true });
  await save.press('Enter');
  await expect(start).toBeFocused();
  await expect(page.getByText('Hãy nhập ngày bắt đầu hợp lệ.')).toBeVisible();
  await start.clear();
  await page.getByLabel('Địa điểm', { exact: true }).selectOption('new');
  await save.click();
  await expect(page.getByRole('textbox', { name: /^Tên địa điểm/ })).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Tên địa điểm cần ít nhất 2 ký tự.');
  expect(traffic.writes).toEqual([]);
});

test('an expired session keeps the event draft and requires a separate save after reauthentication', async ({
  page,
}) => {
  let saves = 0;
  const title = 'Nháp sự kiện khi hết phiên';
  const saved = { ...recordedEvent, id: 21, name: title, status: 'DRAFT' };
  const traffic = await serve(page, rec, {
    ...eventServer(saved).handlers,
    'POST /clans/3/events': (route, call) =>
      ++saves === 1 ? answer(401, null)(route, call) : answer(201, saved)(route, call),
    'POST /auth/refresh': answer(401, null),
  });
  await signIn(page, rec);
  await go(page, '/events/new');
  const name = page.locator('#event-name');
  await name.fill(title);
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Phiên đăng nhập đã hết hạn' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/events\/new$/);
  await dialog.getByLabel('Mật khẩu', { exact: true }).fill('test-password');
  await dialog.getByRole('button', { name: 'Đăng nhập lại', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(name).toHaveValue(title);
  await expect(name).toBeVisible();
  expect(traffic.writes.filter(({ path }) => path === '/clans/3/events')).toHaveLength(1);
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/21\?saved=1$/);
  expect(traffic.writes.filter(({ path }) => path === '/clans/3/events')[1]?.body).toMatchObject({
    name: title,
  });
});

test('an end before the start is named first and as a date and time, not only a time (V6-5)', async ({
  page,
}) => {
  const traffic = await serve(page, rec, {});
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Họp họ thử ngày ngược');
  // Still "Ngày giỗ" with nobody chosen: the reversed dates must not hide behind that error.
  await fillDay(page, 'Ngày bắt đầu', '2027-12-20');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).selectOption('10:00');
  await fillDay(page, 'Ngày kết thúc', '2027-12-19');
  await page.getByLabel('Giờ kết thúc', { exact: true }).selectOption('09:00');
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Thời điểm kết thúc cần sau thời điểm bắt đầu',
  );
  await expect(page.getByLabel('Ngày kết thúc: ngày', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByLabel('Ngày kết thúc: ngày', { exact: true })).toBeFocused();
  expect(traffic.writes).toEqual([]);
});

test('cancel and delete wait under “⋯” and still ask first; focus comes back to the button', async ({
  page,
}) => {
  const published = eventServer({ ...recordedEvent, id: 30, status: 'PUBLISHED', version: 1 });
  const draft = eventServer({ ...recordedEvent, id: 31, status: 'DRAFT', version: 0 });
  const traffic = await serve(page, rec, {
    ...published.handlers,
    ...draft.handlers,
    'POST /clans/3/events/30/cancel': async (route) => {
      published.state.event = { ...published.state.event, status: 'CANCELLED', version: 2 };
      await route.fulfill({ json: envelope(200, published.state.event) });
    },
    'DELETE /clans/3/events/31': answer(200, null),
  });
  await signIn(page, rec);
  await go(page, '/events/30');
  // No large “Quay lại” button: a small link under the breadcrumb leads back to the calendar.
  await expect(page.getByRole('link', { name: 'Lịch sự kiện', exact: true })).toHaveAttribute(
    'href',
    '/events',
  );
  await expect(page.getByRole('link', { name: /Quay lại/ })).toHaveCount(0);
  const more = page.getByRole('button', { name: 'Thao tác khác' });
  const cancel = page.getByRole('button', { name: 'Hủy sự kiện', exact: true });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(cancel).toBeHidden();
  // A click elsewhere closes the list, as does Tab leaving it.
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('heading', { level: 1 }).click();
  await expect(cancel).toBeHidden();
  await more.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).toBeHidden();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  // Choosing still asks; stepping back sends nothing and gives focus back to “⋯”.
  await more.click();
  await cancel.click();
  const ask = page.getByRole('dialog', { name: 'Hủy sự kiện?' });
  await ask.getByRole('button', { name: 'Giữ sự kiện', exact: true }).click();
  await expect(ask).toBeHidden();
  await expect(more).toBeFocused();
  expect(traffic.writes).toEqual([]);
  await more.click();
  await cancel.click();
  await ask.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
  await expect(page.locator('.event-information-status')).toHaveText('Đã hủy');
  // A cancelled event offers neither editing nor “⋯”.
  await expect(page.getByRole('link', { name: 'Chỉnh sửa sự kiện' })).toHaveCount(0);
  await expect(more).toHaveCount(0);

  await go(page, '/events/31');
  await expect(page.getByRole('button', { name: 'Công bố sự kiện' })).toBeVisible();
  await more.click();
  await page.getByRole('button', { name: 'Xóa bản nháp', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Xóa bản nháp?' })
    .getByRole('button', { name: 'Xóa bản nháp', exact: true })
    .click();
  await expect(page).toHaveURL(/\/events$/);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/events/30/cancel',
    'DELETE /clans/3/events/31',
  ]);
  expect(traffic.writes[0]!.body).toEqual({ expectedVersion: 1 });
  expect(traffic.writes[1]!.query.get('expectedVersion')).toBe('0');
  expect(traffic.unauthorized).toEqual([]);
});

test('the long event form keeps “Tạo và công bố” in sight and leads to the first problem (P1-11)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const traffic = await serve(page, rec, {});
  await signIn(page, rec);
  await go(page, '/events/new');
  const bar = page.locator('.form-sticky-actions');
  const publish = bar.getByRole('button', { name: 'Tạo và công bố', exact: true });
  // On a 720p screen the form runs far below the fold; its buttons stay at the bottom edge.
  await expect(publish).toBeInViewport();
  await expect(bar.getByRole('link', { name: 'Hủy', exact: true })).toBeInViewport();
  await publish.click();
  await expect(bar).toContainText('Còn 1 lỗi');
  await page.mouse.wheel(0, 2000);
  await bar.getByRole('button', { name: 'Đến lỗi đầu tiên', exact: true }).click();
  // The label also reads out the message under it, so match its start.
  const name = page.getByLabel(/^Tên sự kiện \*/);
  await expect(name).toBeFocused();
  await expect(name).toBeInViewport();
  await name.fill('Họp họ cuối năm');
  await expect(bar).not.toContainText('lỗi');
  expect(traffic.writes).toEqual([]);
});
