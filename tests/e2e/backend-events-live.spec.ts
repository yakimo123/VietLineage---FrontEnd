import { expect, test } from '@playwright/test';
import {
  assertOwnedLoopback,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
} from '../support/live-backend';
import { expectNoSideScroll, go } from '../support/stitch-replay';
import { fillDay } from '../support/date-time';

test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in isolated loopback H2 only; creates unique fictional data.',
);
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  viewport: { width: 1440, height: 1000 },
});
test.setTimeout(150_000);
const password = 'NativeEventsTest2026!';
type Event = {
  id: number;
  name: string;
  description?: string;
  status: string;
  version: number;
  startTime: string;
  endTime?: string;
  timeZone: string;
};
test.beforeAll(({ baseURL }) => assertOwnedLoopback(baseURL));

test('a real owner creates, publishes and merges a stale edit on the Stitch screens', async ({
  page,
  request,
}) => {
  const email = fixtureEmail();
  const suffix = suffixOf(email);
  const owner = await register(request, email, password, 'Chủ sở hữu sự kiện thử riêng');
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    {
      name: `Dòng họ sự kiện ${suffix}`,
      code: `EV-${suffix}`,
      description: 'Kiểm thử riêng FE–BE.',
    },
    owner.accessToken,
  );
  const read = (path: string) =>
    call<Event>(request, `/clans/${clan.id}/events${path}`, 'GET', undefined, owner.accessToken);

  await uiLogin(page, email, password, clan.name);
  await go(page, '/events/new');
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill('Sum họp gia đình kiểm thử');
  await page.getByLabel(/^Loại sự kiện \*/).selectOption('CLAN_MEETING');
  await fillDay(page, 'Ngày bắt đầu', '2027-05-20');
  await page.getByLabel('Giờ bắt đầu', { exact: true }).selectOption('08:00');
  await page.getByLabel('Giờ kết thúc', { exact: true }).selectOption('11:00');
  await page
    .getByRole('textbox', { name: 'Nội dung', exact: true })
    .fill('Nội dung lưu từ trình duyệt qua API thật.');
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/\d+\?saved=1$/);
  const eventId = Number(/\/events\/(\d+)/.exec(page.url())![1]);
  await expect(
    page.getByRole('heading', { name: 'Sum họp gia đình kiểm thử', level: 1 }),
  ).toBeVisible();
  const draft = await read(`/${eventId}`);
  expect(draft.status).toBe('DRAFT');
  expect(draft.startTime).toBe('2027-05-20T08:00:00');
  expect(draft.endTime).toBe('2027-05-20T11:00:00');
  expect(draft.timeZone).toBe('Asia/Ho_Chi_Minh');

  await page.getByRole('button', { name: 'Công bố sự kiện' }).click();
  await page
    .getByRole('dialog', { name: 'Công bố sự kiện?' })
    .getByRole('button', { name: 'Công bố', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Công bố sự kiện' })).toHaveCount(0);
  // Cancelling waits under “⋯” (Thao tác khác) beside the edit button.
  await page.getByRole('button', { name: 'Thao tác khác' }).click();
  await expect(page.getByRole('button', { name: 'Hủy sự kiện' })).toBeVisible();
  await page.keyboard.press('Escape');
  const published = await read(`/${eventId}`);
  expect(published).toMatchObject({
    status: 'PUBLISHED',
    description: 'Nội dung lưu từ trình duyệt qua API thật.',
    version: 1,
  });

  await page.getByRole('link', { name: 'Chỉnh sửa sự kiện' }).click();
  const name = page.getByLabel('Tên sự kiện *', { exact: true });
  await name.fill('Nội dung người dùng chưa lưu');
  // Another administrator saves first.
  await call(
    request,
    `/clans/${clan.id}/events/${eventId}`,
    'PATCH',
    { expectedVersion: published.version, description: 'Bản khác cập nhật từ API kiểm thử.' },
    owner.accessToken,
  );
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.locator('.event-form-page [role="alert"]')).toContainText(
    'vừa được cập nhật ở nơi khác',
  );
  await expect(name).toHaveValue('Nội dung người dùng chưa lưu');
  const untouched = await read(`/${eventId}`);
  expect(untouched.name).toBe('Sum họp gia đình kiểm thử');
  expect(untouched.version).toBe(2);
  await expect(page.locator('.api-changed-elsewhere')).toContainText('Người khác vừa đổi nội dung');
  await page.getByRole('button', { name: 'Gộp vào bản mới nhất' }).click();
  await expect(page.getByRole('textbox', { name: 'Nội dung', exact: true })).toHaveValue(
    'Bản khác cập nhật từ API kiểm thử.',
  );
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/events/${eventId}\\?saved=1$`));
  const merged = await read(`/${eventId}`);
  expect(merged).toMatchObject({
    name: 'Nội dung người dùng chưa lưu',
    description: 'Bản khác cập nhật từ API kiểm thử.',
    startTime: '2027-05-20T08:00:00',
    version: 3,
  });
  await expectNoSideScroll(page);

  // Reminder choices belong to the account and are saved as the in-app channel only.
  await go(page, '/notifications');
  await page.getByRole('button', { name: 'Cài đặt nhắc lịch', exact: true }).click();
  await page.getByRole('switch', { name: /Ngày giỗ/ }).uncheck();
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
  await expect(page.getByText('Đã lưu cài đặt thông báo.')).toBeVisible();
  const preferences = await call<{ eventType: string; channel: string; enabled: boolean }[]>(
    request,
    '/notifications/preferences',
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(preferences).toHaveLength(4);
  expect(preferences.find((item) => item.eventType === 'MEMORIAL')).toMatchObject({
    channel: 'IN_APP',
    enabled: false,
  });
});

test('a real owner keeps the clan places: add, rename, and a place in use cannot be removed', async ({
  page,
  request,
}) => {
  const email = fixtureEmail();
  const suffix = suffixOf(email);
  const owner = await register(request, email, password, 'Chủ sở hữu địa điểm thử riêng');
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    { name: `Dòng họ địa điểm ${suffix}`, code: `PL-${suffix}` },
    owner.accessToken,
  );
  await uiLogin(page, email, password, clan.name);
  await go(page, '/events');
  await page.getByRole('button', { name: 'Địa điểm', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Địa điểm của dòng họ' });
  await sheet.getByRole('button', { name: 'Thêm địa điểm' }).click();
  const form = page.getByRole('dialog', { name: 'Thêm địa điểm' });
  await form.getByLabel('Tên địa điểm *').fill('Nhà thờ họ kiểm thử');
  await form.getByLabel('Địa chỉ', { exact: true }).fill('Xóm Đông');
  await form.getByLabel('Tỉnh/thành').fill('Hà Tĩnh');
  await form.getByRole('button', { name: 'Thêm địa điểm', exact: true }).click();
  await expect(sheet.getByRole('heading', { name: 'Nhà thờ họ kiểm thử' })).toBeVisible();
  type Place = { id: number; name: string; address?: string; province?: string };
  const places = await call<{ content: Place[] }>(
    request,
    `/clans/${clan.id}/locations?page=0&size=20`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(places.content).toHaveLength(1);
  const place = places.content[0]!;
  expect(place).toMatchObject({ address: 'Xóm Đông', province: 'Hà Tĩnh' });
  await sheet.getByRole('button', { name: 'Sửa Nhà thờ họ kiểm thử' }).click();
  const edit = page.getByRole('dialog', { name: 'Sửa địa điểm' });
  await edit.getByLabel('Tên địa điểm *').fill('Nhà thờ họ đã đổi tên');
  await edit.getByRole('button', { name: 'Lưu địa điểm' }).click();
  await expect(sheet.getByRole('heading', { name: 'Nhà thờ họ đã đổi tên' })).toBeVisible();
  const renamed = await call<Place>(
    request,
    `/clans/${clan.id}/locations/${place.id}`,
    'GET',
    undefined,
    owner.accessToken,
  );
  expect(renamed).toMatchObject({ name: 'Nhà thờ họ đã đổi tên', address: 'Xóm Đông' });
  // An event now gathers there, so the server keeps the place.
  await call(
    request,
    `/clans/${clan.id}/events`,
    'POST',
    {
      name: 'Họp họ tại nhà thờ',
      type: 'CLAN_MEETING',
      startTime: '2027-02-10T09:00:00',
      locationId: place.id,
    },
    owner.accessToken,
  );
  await sheet.getByRole('button', { name: 'Xóa Nhà thờ họ đã đổi tên' }).click();
  await sheet.getByRole('button', { name: 'Xóa địa điểm' }).click();
  await expect(sheet.getByRole('alert')).toContainText('đang được dùng cho sự kiện');
  await call(
    request,
    `/clans/${clan.id}/locations/${place.id}`,
    'GET',
    undefined,
    owner.accessToken,
  );
});

test('a real owner cancels and deletes from “⋯”, each only after confirming', async ({
  page,
  request,
}) => {
  const email = fixtureEmail();
  const suffix = suffixOf(email);
  const owner = await register(request, email, password, 'Chủ sở hữu hủy sự kiện thử riêng');
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    { name: `Dòng họ hủy sự kiện ${suffix}`, code: `EC-${suffix}` },
    owner.accessToken,
  );
  const events = `/clans/${clan.id}/events`;
  const read = (id: number, expected = 200) =>
    call<Event>(request, `${events}/${id}`, 'GET', undefined, owner.accessToken, expected);
  const create = (name: string) =>
    call<Event>(
      request,
      events,
      'POST',
      { name, type: 'CLAN_MEETING', startTime: '2027-03-15T09:00:00' },
      owner.accessToken,
    );
  const published = await create('Họp họ sẽ hủy');
  await call(
    request,
    `${events}/${published.id}/publish`,
    'POST',
    { expectedVersion: published.version },
    owner.accessToken,
    200,
  );
  const draft = await create('Bản nháp sẽ xóa');

  await uiLogin(page, email, password, clan.name);
  await go(page, `/events/${published.id}`);
  const more = page.getByRole('button', { name: 'Thao tác khác' });
  // Stepping back from the question changes nothing on the server.
  await more.click();
  await page.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
  const ask = page.getByRole('dialog', { name: 'Hủy sự kiện?' });
  await ask.getByRole('button', { name: 'Giữ sự kiện', exact: true }).click();
  await expect(more).toBeFocused();
  expect((await read(published.id)).status).toBe('PUBLISHED');
  await more.click();
  await page.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
  await ask.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
  await expect(page.locator('.event-information-status')).toHaveText('Đã hủy');
  await expect(more).toHaveCount(0);
  expect((await read(published.id)).status).toBe('CANCELLED');

  await go(page, `/events/${draft.id}`);
  await more.click();
  await page.getByRole('button', { name: 'Xóa bản nháp', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Xóa bản nháp?' })
    .getByRole('button', { name: 'Xóa bản nháp', exact: true })
    .click();
  await expect(page).toHaveURL(/\/events$/);
  await read(draft.id, 404);
  await expectNoSideScroll(page);
});
