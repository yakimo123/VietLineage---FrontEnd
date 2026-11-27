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
  type Call,
  type Handler,
} from '../support/stitch-replay';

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
  await page.getByLabel('Ngày bắt đầu', { exact: true }).fill('2027-01-30');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).fill('10:00');
  await page.getByLabel('Giờ kết thúc', { exact: true }).fill('11:00');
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
  await page.getByLabel('Ngày bắt đầu', { exact: true }).fill('2027-01-30');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).fill('09:00');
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
    'GET /notifications': (route, call) => {
      reads.push(call);
      return route.fulfill({
        json: envelope(
          200,
          paged(
            [
              {
                id: 80,
                eventId: 1,
                title: 'Event reminder',
                status: read ? 'READ' : 'SENT',
                createdAt: '2026-10-21T19:00:00',
              },
            ],
            12,
          ),
        ),
      });
    },
    'POST /notifications/80/read': async (route, call) => {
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
  await page.getByRole('switch', { name: /Ngày giỗ/ }).uncheck();
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
  await expect(page.getByText('Đã lưu cài đặt thông báo.')).toBeVisible();
  const writes = traffic.writes.map((call) => ({ path: call.path, body: call.body }));
  expect(writes).toEqual([
    { path: '/notifications/80/read', body: null },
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
  await expect(page.getByText('Kho ảnh riêng của dòng họ đang được hoàn thiện')).toBeVisible();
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
  await page.getByLabel('Giờ bắt đầu', { exact: true }).fill('08:00');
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
  expect(traffic.writes).toEqual([]);
});

test('publishing refuses missing honoree, past dates, and missing start time (N4)', async ({
  page,
}) => {
  const traffic = await serve(page, rec, {});
  await signIn(page, rec);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Giỗ thử nghiệm');
  await page.getByLabel('Ngày bắt đầu', { exact: true }).fill('2001-01-01');
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Hãy chọn người được giỗ');

  const person = page.getByRole('combobox', { name: 'Người được giỗ (người đã mất)' });
  await person.click();
  await person.fill('Lê Đình Thuận');
  await page.getByRole('option', { name: /Lê Đình Thuận/ }).click();
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không thể công bố sự kiện có ngày đã qua');

  await page.getByLabel('Ngày bắt đầu', { exact: true }).fill('2027-05-01');
  await page.getByRole('button', { name: 'Tạo và công bố', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Cần chọn giờ bắt đầu trước khi công bố.');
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
