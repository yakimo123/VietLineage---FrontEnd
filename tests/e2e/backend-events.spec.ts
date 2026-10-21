import { expect, test, type Page, type Route } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires isolated API mode, intercepted contracts not live backend evidence.',
);
const user = {
  id: 42,
  email: 'events-contract@example.test',
  fullName: 'Tài khoản kiểm thử sự kiện',
  status: 'ACTIVE',
  emailVerified: true,
  phoneVerified: false,
};
const serverPage = (content: unknown[]) => ({
  content,
  pageNumber: 0,
  pageSize: 12,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
  last: true,
});
const initial = {
  id: 10,
  clanId: 1,
  organizerId: 42,
  name: 'Họp gia đình từ BE',
  description: 'Nội dung cuộc họp chính thức.',
  type: 'CLAN_MEETING',
  status: 'DRAFT',
  startTime: '2027-01-30T10:00:00',
  endTime: '2027-01-30T12:00:00',
  version: 3,
  timeZone: 'Asia/Ho_Chi_Minh',
};
type EventRecord = typeof initial;
async function contracts(
  page: Page,
  options: { conflict?: boolean; uploadUnavailable?: boolean } = {},
) {
  const state = {
    events: [structuredClone(initial)],
    requests: [] as { path: string; method: string; body?: unknown; query: string }[],
    location: undefined as
      { id: number; clanId: number; name: string; [key: string]: unknown } | undefined,
    read: false,
    enabled: true,
    rules: [] as unknown[],
  };
  const reply = (route: Route, data: unknown, status = 200) =>
    route.fulfill({ status, json: { status, data } });
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace('/api/v1', ''),
      method = request.method();
    const body = request.postData() ? request.postDataJSON() : undefined;
    state.requests.push({ path, method, body, query: url.search });
    if (path === '/auth/login')
      return reply(route, {
        accessToken: 'events-test-only',
        refreshToken: 'events-refresh-test-only',
        tokenType: 'Bearer',
        expiresIn: 3600,
        user,
      });
    expect(request.headers().authorization).toBe('Bearer events-test-only');
    if (path === '/users/me') return reply(route, user);
    if (path === '/clans')
      return reply(route, serverPage([{ id: 1, name: 'Dòng họ kiểm thử', code: 'EVENT-TEST' }]));
    if (path === '/family-trees')
      return reply(
        route,
        serverPage([{ id: 11, clanId: 1, version: 8, name: 'Cây lịch giỗ thử' }]),
      );
    if (path === '/family-members')
      return reply(
        route,
        serverPage([
          {
            id: 101,
            familyTreeId: 11,
            version: 6,
            fullName: 'Nguyễn Văn Khải',
            lifeStatus: 'DECEASED',
          },
        ]),
      );
    if (path === '/clans/1/events' && method === 'GET')
      return reply(route, serverPage(state.events));
    if (path === '/clans/1/events' && method === 'POST') {
      const created = { ...initial, ...body, id: 20, status: 'DRAFT', version: 0 } as EventRecord;
      state.events.push(created);
      return reply(route, created, 201);
    }
    const eventMatch = /^\/clans\/1\/events\/(\d+)$/.exec(path);
    if (eventMatch) {
      const item = state.events.find((event) => event.id === Number(eventMatch[1]))!;
      if (method === 'GET') return reply(route, item);
      if (method === 'PATCH') {
        expect(body.expectedVersion).toBe(item.version);
        if (options.conflict)
          return route.fulfill({
            status: 409,
            json: { status: 409, errorCode: 'EVENT_VERSION_CONFLICT' },
          });
        Object.assign(item, body, { version: item.version + 1 });
        return reply(route, item);
      }
      if (method === 'DELETE') {
        expect(url.searchParams.get('expectedVersion')).toBe(String(item.version));
        expect(body).toBeUndefined();
        state.events = state.events.filter((event) => event !== item);
        return route.fulfill({ status: 204 });
      }
    }
    const lifecycle = /^\/clans\/1\/events\/(\d+)\/(publish|cancel)$/.exec(path);
    if (lifecycle) {
      const item = state.events.find((event) => event.id === Number(lifecycle[1]))!;
      expect(body.expectedVersion).toBe(item.version);
      item.status = lifecycle[2] === 'publish' ? 'PUBLISHED' : 'CANCELLED';
      item.version++;
      return reply(route, item);
    }
    if (path === '/clans/1/locations' && method === 'GET')
      return reply(route, serverPage(state.location ? [state.location] : []));
    if (path === '/clans/1/locations' && method === 'POST') {
      state.location = { ...body, id: 5, clanId: 1 };
      return reply(route, state.location, 201);
    }
    if (path === '/clans/1/locations/5' && method === 'PATCH') {
      Object.assign(state.location!, body);
      return reply(route, state.location);
    }
    if (path === '/clans/1/locations/5' && method === 'DELETE') {
      state.location = undefined;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/notification-rules') && method === 'GET') return reply(route, state.rules);
    if (path.endsWith('/notification-rules') && method === 'POST') {
      state.rules.push({ id: 7, eventId: 10, ...body, version: 0 });
      return reply(route, state.rules.at(-1), 201);
    }
    if (path.endsWith('/media') && method === 'GET') return reply(route, serverPage([]));
    if (path.endsWith('/media/uploads'))
      return route.fulfill({
        status: 503,
        json: { status: 503, errorCode: 'STORAGE_UNAVAILABLE' },
      });
    if (path === '/notifications')
      return reply(
        route,
        serverPage([
          {
            id: 80,
            eventId: 10,
            title: 'Nhắc lịch gia đình từ BE',
            status: state.read ? 'READ' : 'SENT',
            createdAt: '2027-01-29T10:00:00',
          },
        ]),
      );
    if (path === '/notifications/preferences')
      return reply(route, [{ eventType: 'MEMORIAL', channel: 'IN_APP', enabled: state.enabled }]);
    if (path === '/notifications/80/read') {
      expect(body).toBeUndefined();
      state.read = true;
      return route.fulfill({ status: 204 });
    }
    if (path === '/notifications/preferences/MEMORIAL') {
      expect(body.channel).toBe('IN_APP');
      state.enabled = body.enabled;
      return reply(route, { eventType: 'MEMORIAL', channel: 'IN_APP', enabled: state.enabled });
    }
    if (path === '/clans/1/members/101/anniversaries' && method === 'GET')
      return reply(route, {
        memberId: 101,
        year: Number(url.searchParams.get('year')),
        treeVersion: 8,
        memberVersion: 6,
        status: 'READY',
        reason: 'SOLAR_EXACT',
        occurrences: [{ solarDate: '2027-05-20', leapMonth: false, dayAdjusted: false }],
      });
    if (path === '/clans/1/members/101/anniversaries' && method === 'POST') {
      expect(body.expectedTreeVersion).toBe(8);
      expect(body.expectedMemberVersion).toBe(6);
      expect(body.time).toBe('08:00:00');
      return reply(route, [{ ...initial, id: 30, type: 'MEMORIAL', name: body.name }]);
    }
    return route.fulfill({ status: 404, json: { status: 404 } });
  });
  return state;
}
async function openEvents(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Events2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await page.locator('.bw-clan-choice').first().click();
  await page
    .getByRole('navigation', { name: 'Chức năng không gian gia phả' })
    .getByRole('button', { name: 'Sự kiện & ngày giỗ', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Lịch hẹn của dòng họ' })).toBeVisible();
}

test('events desktop creates and publishes a native draft with exact Vietnam time and no overflow', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await contracts(page);
  await openEvents(page);
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  const form = page.locator('form.bke-editor');
  await form.getByLabel('Tên sự kiện *').fill('Ngày sum họp mới');
  await form.getByLabel('Bắt đầu', { exact: true }).fill('2027-01-30T10:00');
  await form.getByLabel('Kết thúc', { exact: true }).fill('2027-01-30T11:00');
  await form.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ngày sum họp mới', exact: true })).toBeVisible();
  const write = state.requests.find(
    (request) => request.path === '/clans/1/events' && request.method === 'POST',
  )!.body as Record<string, unknown>;
  expect(write.startTime).toBe('2027-01-30T10:00:00');
  expect(write.endTime).toBe('2027-01-30T11:00:00');
  expect(write).not.toHaveProperty('attendeeCount');
  await page.getByRole('button', { name: 'Công bố', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(page.locator('.bke-detail-title')).toContainText('Đã công bố');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1),
  ).toBe(false);
  await page.screenshot({ path: info.outputPath('native-events-desktop.png'), fullPage: true });
});
test('event conflict keeps typed draft rather than claiming success or overwriting', async ({
  page,
}) => {
  await contracts(page, { conflict: true });
  await openEvents(page);
  await page.locator('.bke-event-card').first().click();
  await page.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
  await page.getByLabel('Tên sự kiện *').fill('Nội dung cần đối chiếu');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Dữ liệu hoặc trạng thái đã thay đổi');
  await expect(page.getByLabel('Tên sự kiện *')).toHaveValue('Nội dung cần đối chiếu');
  await expect(page.getByText('Đã cập nhật sự kiện trên máy chủ.')).toHaveCount(0);
});
test('locations use real create/PATCH/DELETE fields and no fake version contract', async ({
  page,
}) => {
  const state = await contracts(page);
  await openEvents(page);
  await page.getByRole('button', { name: 'Địa điểm', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm địa điểm', exact: true }).click();
  await page.getByLabel('Tên địa điểm *').fill('Nhà thờ họ mới');
  await page.getByLabel('Địa chỉ', { exact: true }).fill('Địa chỉ kiểm thử');
  await page.getByRole('button', { name: 'Lưu địa điểm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nhà thờ họ mới' })).toBeVisible();
  await page.getByRole('button', { name: 'Chỉnh sửa địa điểm', exact: true }).click();
  await page.getByLabel('Tên địa điểm *').fill('Nhà thờ họ đã sửa');
  await page.getByRole('button', { name: 'Lưu địa điểm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nhà thờ họ đã sửa' })).toBeVisible();
  await page.getByRole('button', { name: 'Xóa địa điểm', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận xóa địa điểm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nhà thờ họ đã sửa' })).toHaveCount(0);
  expect(
    state.requests.find(
      (request) => request.method === 'PATCH' && request.path === '/clans/1/locations/5',
    )!.body,
  ).not.toHaveProperty('expectedVersion');
});
test('notifications remain global, save real IN_APP preference and mark only one item read', async ({
  page,
}) => {
  const state = await contracts(page);
  await openEvents(page);
  await page
    .getByRole('navigation', { name: 'Chức năng không gian gia phả' })
    .getByRole('button', { name: 'Thông báo', exact: true })
    .click();
  await expect(page.getByText('Nhắc lịch gia đình từ BE', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Đánh dấu đã đọc', exact: true }).click();
  await expect(page.getByLabel('Đã đọc', { exact: true })).toBeVisible();
  await page
    .locator('.bke-preference')
    .filter({ hasText: 'Ngày giỗ / tưởng niệm' })
    .getByRole('button', { name: 'Tắt', exact: true })
    .click();
  await expect.poll(() => state.enabled).toBe(false);
  const inbox = state.requests.filter((request) => request.path === '/notifications');
  expect(inbox.every((request) => !request.query.includes('clanId'))).toBe(true);
  expect(state.requests.filter((request) => request.path.includes('/read'))).toHaveLength(1);
});
test('media provider unavailable stays honest with no external upload or finalize', async ({
  page,
}) => {
  const state = await contracts(page, { uploadUnavailable: true });
  await openEvents(page);
  await page.locator('.bke-event-card').first().click();
  await page.getByText('Tư liệu riêng tư của sự kiện', { exact: true }).click();
  await page.getByLabel('Chọn ảnh JPEG / PNG / WebP / GIF, tối đa 20 MB').setInputFiles({
    name: 'sample.png',
    mimeType: 'image/png',
    buffer: Buffer.from('fixture-image'),
  });
  await page.getByRole('button', { name: 'Tải lên và gắn tư liệu', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Dịch vụ chưa sẵn sàng');
  expect(state.requests.filter((request) => request.path.includes('/finalize'))).toHaveLength(0);
  await expect(
    page.getByText('BE đã niêm phong và gắn tư liệu riêng tư vào sự kiện.', { exact: true }),
  ).toHaveCount(0);
});
test('anniversary selects an authorized reference tree and uses server preview versions', async ({
  page,
}) => {
  const state = await contracts(page);
  await openEvents(page);
  await page.getByLabel('Cây gia phả tham chiếu').selectOption('11');
  await page.getByRole('button', { name: 'Lịch giỗ', exact: true }).click();
  await page.getByRole('combobox', { name: 'Hồ sơ', exact: true }).selectOption('101');
  await page.getByLabel('Năm cần lập lịch').fill('2027');
  await page.getByRole('button', { name: 'Xem trước lịch giỗ', exact: true }).click();
  await expect(page.getByText('20/05/2027 (dương lịch)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tạo bản nháp lịch giỗ', exact: true }).click();
  await expect
    .poll(() =>
      state.requests.some(
        (request) =>
          request.path === '/clans/1/members/101/anniversaries' && request.method === 'POST',
      ),
    )
    .toBe(true);
  await expect(page.getByRole('heading', { name: 'Lịch hẹn của dòng họ' })).toBeVisible();
});
