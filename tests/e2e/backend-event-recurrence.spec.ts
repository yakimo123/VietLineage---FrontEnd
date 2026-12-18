import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');
test.use({ viewport: { width: 1280, height: 720 }, timezoneId: 'America/Los_Angeles' });

const base = '/clans/3/event-recurrences';
const now = new Date('2027-01-03T17:45:00Z');
const series = {
  id: 42,
  clanId: 3,
  version: 4,
  name: 'Họp chi trưởng',
  description: 'Buổi họp định kỳ',
  durationMinutes: 60,
  pattern: 'WEEKLY',
  interval: 2,
  startDate: '2027-01-10',
  startTime: '08:15:00',
  endCondition: 'AFTER_COUNT',
  maxOccurrences: 4,
  generatedCount: 2,
  status: 'ACTIVE',
};

async function openEvents(page: Page, role: 'owner' | 'member', handlers: Record<string, Handler>) {
  const rec = recording(role);
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  await go(page, '/events');
  await page.clock.setFixedTime(now);
  return traffic;
}

async function openRecurrences(page: Page, handlers: Record<string, Handler> = {}) {
  const traffic = await openEvents(page, 'owner', {
    [`GET ${base}`]: answer(200, paged([], 20)),
    ...handlers,
  });
  await page.getByRole('button', { name: 'Sự kiện định kỳ' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sự kiện định kỳ' });
  await expect(dialog).toBeVisible();
  return { traffic, dialog };
}

test('previews four weekly dates, preserves form across tabs and creates only from a matching preview', async ({
  page,
}, testInfo) => {
  const first = ['2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31'];
  const later = ['2027-01-10', '2027-01-24', '2027-02-07', '2027-02-21'];
  let created = false;
  const { traffic, dialog } = await openRecurrences(page, {
    [`GET ${base}`]: (route, call) => answer(200, paged(created ? [series] : [], 20))(route, call),
    [`POST ${base}/preview`]: (route, call) => {
      const { interval } = call.body as { interval: number };
      return answer(200, {
        slots: (interval === 1 ? first : later).map((date, index) => ({ date, index })),
        hasMore: interval === 1,
      })(route, call);
    },
    [`POST ${base}`]: (route, call) => {
      created = true;
      return answer(200, { series, eventIds: [201, 202, 203, 204], hasMore: false })(route, call);
    },
  });
  const name = dialog.getByRole('textbox', { name: 'Tên sự kiện' });
  const date = dialog.getByLabel('Ngày bắt đầu (dương lịch): ngày', { exact: true });
  const time = dialog.getByLabel('Giờ Việt Nam', { exact: true });
  const interval = dialog.getByRole('spinbutton', { name: 'Khoảng cách giữa các kỳ' });
  const preview = dialog.getByRole('button', { name: 'Xem trước lịch' });
  const create = dialog.getByRole('button', { name: /Tạo (?:\d+ )?bản nháp/ });
  await expect(date).toHaveValue('04');
  await name.fill('Họp họ đầu năm');
  const month = dialog.getByLabel('Ngày bắt đầu (dương lịch): tháng', { exact: true });
  await month.fill('02');
  await date.fill('31');
  await expect(dialog.getByText('Ngày này không có trên lịch.')).toBeVisible();
  await expect(preview).toBeDisabled();
  await month.fill('01');
  await date.fill('10');
  await time.fill('08:15');
  await dialog.getByLabel('Sinh bản nháp đến ngày: ngày', { exact: true }).fill('01');
  await dialog.getByLabel('Sinh bản nháp đến ngày: tháng', { exact: true }).fill('03');
  await dialog.getByLabel('Sinh bản nháp đến ngày: năm', { exact: true }).fill('2027');
  const createTab = dialog.getByRole('tab', { name: 'Tạo chuỗi mới' });
  const listTab = dialog.getByRole('tab', { name: 'Chuỗi đã tạo (0)' });
  await createTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(listTab).toBeFocused();
  await expect(listTab).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByText('Chưa có chuỗi sự kiện.')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(name).toHaveValue('Họp họ đầu năm');
  await expect(time).toHaveValue('08:15');
  await expect(dialog.getByLabel('Kiểu lặp')).toHaveValue('WEEKLY');
  await expect(dialog.getByRole('spinbutton', { name: 'Số lần' })).toHaveValue('4');
  await expect(dialog.getByText(/Mỗi 1 tuần.*Chủ nhật, 10\/01\/2027.*08:15.*4 lần/)).toBeVisible();
  await expect(create).toBeDisabled();
  await preview.click();
  const slots = dialog.getByRole('list', { name: 'Các ngày dự kiến' });
  await expect(slots.getByRole('listitem')).toHaveCount(4);
  await expect(slots.getByRole('listitem').first()).toContainText('Chủ nhật');
  await expect(slots.locator('time').last()).toHaveText('31/01/2027');
  await expect(dialog.getByText('Còn kỳ sau', { exact: false })).toBeVisible();
  await expect(preview).toBeInViewport({ ratio: 1 });
  await expect(create).toBeInViewport({ ratio: 1 });
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'Tạo chuỗi sự kiện');
  await dialog.screenshot({ path: testInfo.outputPath('recurrence-create-1280.png') });

  await interval.fill('2');
  await expect(create).toBeDisabled();
  await expect(dialog.getByText('Bạn đã sửa thiết lập, hãy xem trước lại.')).toBeVisible();
  await preview.click();
  await expect(slots.locator('time').last()).toHaveText('21/02/2027');
  await expect(create).toHaveText('Tạo 4 bản nháp');
  await create.click();
  await expect(dialog.getByRole('tab', { name: 'Chuỗi đã tạo (1)' })).toBeVisible();
  await expect(dialog.getByText('Đã tạo 4 bản nháp.', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Các kỳ là bản nháp, hãy mở từng kỳ để công bố.')).toBeVisible();
  // Drafts are numbered in order instead of showing database ids.
  await expect(dialog.getByRole('link', { name: 'Bản nháp 1', exact: true })).toHaveAttribute(
    'href',
    '/events/201',
  );
  await expect(dialog.getByText(/#\d+/)).toHaveCount(0);
  const expected = {
    event: {
      name: 'Họp họ đầu năm',
      description: null,
      type: 'CLAN_MEETING',
      startTime: '2027-01-10T08:15:00',
      endTime: null,
      relatedMemberId: null,
      locationId: null,
    },
    pattern: 'WEEKLY',
    interval: 2,
    endCondition: 'AFTER_COUNT',
    maxOccurrences: 4,
    through: '2027-03-01',
  };
  expect(traffic.writes.filter((call) => call.path === base).map((call) => call.body)).toEqual([
    expected,
  ]);
  expect(
    traffic.writes.filter((call) => call.path === base + '/preview').map((call) => call.body),
  ).toEqual([{ ...expected, interval: 1 }, expected]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(preview).toBeInViewport({ ratio: 1 });
  await expect(create).toBeInViewport({ ratio: 1 });
  await expectNoSideScroll(page);
  await dialog.screenshot({ path: testInfo.outputPath('recurrence-mobile.png') });
});

test('only shows the fields for the chosen lunar and end rules, with useful empty preview and retry', async ({
  page,
}) => {
  let offline = true;
  const { traffic, dialog } = await openRecurrences(page, {
    [`POST ${base}/preview`]: (route, call) =>
      (offline ? answer(500, null, 'INTERNAL_ERROR') : answer(200, { slots: [], hasMore: false }))(
        route,
        call,
      ),
  });
  const pattern = dialog.getByLabel('Kiểu lặp');
  const end = dialog.getByRole('combobox', { name: 'Kết thúc chuỗi' });
  await pattern.selectOption('YEARLY_LUNAR');
  await expect(dialog.getByLabel('Nếu mốc gốc là tháng nhuận')).toBeVisible();
  await expect(dialog.getByLabel('Ngày 30 âm khi tháng thiếu')).toBeVisible();
  await expect(dialog.getByText(/Mỗi 1 năm âm lịch/)).toBeVisible();
  await end.selectOption('UNTIL_DATE');
  await expect(dialog.getByLabel('Ngày kết thúc: ngày', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('spinbutton', { name: 'Số lần' })).toHaveCount(0);
  await pattern.selectOption('WEEKLY');
  await expect(dialog.getByLabel('Nếu mốc gốc là tháng nhuận')).toHaveCount(0);
  await expect(dialog.getByLabel('Ngày 30 âm khi tháng thiếu')).toHaveCount(0);
  await end.selectOption('NEVER');
  await expect(dialog.getByLabel('Ngày kết thúc: ngày', { exact: true })).toHaveCount(0);
  await dialog.getByRole('textbox', { name: 'Tên sự kiện' }).fill('Lịch không có kỳ trong khoảng');
  const preview = dialog.getByRole('button', { name: 'Xem trước lịch' });
  await preview.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  offline = false;
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await expect(dialog.getByText('Chưa có kỳ nào trong khoảng đã chọn.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tạo bản nháp' })).toBeDisabled();
  for (const call of traffic.writes.filter((item) => item.path === base + '/preview')) {
    expect(call.body).toMatchObject({ pattern: 'WEEKLY', endCondition: 'NEVER' });
    expect(call.body).not.toHaveProperty('leapPolicy');
    expect(call.body).not.toHaveProperty('day30Policy');
    expect(call.body).not.toHaveProperty('maxOccurrences');
    expect(call.body).not.toHaveProperty('untilDate');
  }
});

test('updates future drafts and confirms stop with the current series version', async ({
  page,
}, testInfo) => {
  let current = series;
  const { traffic, dialog } = await openRecurrences(page, {
    [`GET ${base}`]: (route, call) => answer(200, paged([current], 20))(route, call),
    [`POST ${base}/42/edit-future`]: (route, call) => {
      current = { ...series, version: 5, name: 'Họp chi đầu tháng', startTime: '09:30:00' };
      return answer(200, { series: current, updatedDrafts: 1, preservedOccurrences: 1 })(
        route,
        call,
      );
    },
    [`POST ${base}/42/stop`]: (route, call) => {
      current = { ...current, version: 6, status: 'STOPPED' };
      return answer(200, current)(route, call);
    },
  });
  await dialog.getByRole('tab', { name: 'Chuỗi đã tạo (1)' }).click();
  await expect(dialog.getByText('Đang hoạt động', { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Mỗi 2 tuần/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Sửa các kỳ tương lai' }).click();
  await expect(dialog.getByText(/Chỉ đổi các bản nháp tương lai chưa sửa tay/)).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Tên sự kiện' }).fill('Họp chi đầu tháng');
  await dialog.getByLabel('Giờ tổ chức').fill('09:30');
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(dialog.getByText('Đã cập nhật 1 kỳ, giữ nguyên 1 kỳ.')).toBeVisible();
  await expect(dialog.getByText('Họp chi đầu tháng', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Dừng chuỗi', exact: true }).click();
  await expect(dialog.getByText('Không sinh thêm kỳ mới. Các kỳ đã có giữ nguyên.')).toBeVisible();
  // Backing out says what it does, so it is not read as cancelling an event.
  await dialog.getByRole('button', { name: 'Không dừng', exact: true }).click();
  await expect(dialog.getByText('Không sinh thêm kỳ mới. Các kỳ đã có giữ nguyên.')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Dừng chuỗi', exact: true }).click();
  expect(traffic.writes.filter((call) => call.path.endsWith('/stop'))).toHaveLength(0);
  await dialog.screenshot({ path: testInfo.outputPath('recurrence-series-1280.png') });
  await dialog.getByRole('button', { name: 'Xác nhận dừng' }).click();
  await expect(dialog.getByText('Đã dừng', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Sinh thêm kỳ' })).toHaveCount(0);
  expect(traffic.writes.find((call) => call.path.endsWith('/edit-future'))?.body).toEqual({
    expectedVersion: 4,
    name: 'Họp chi đầu tháng',
    description: series.description,
    time: '09:30:00',
    durationMinutes: 60,
  });
  expect(traffic.writes.find((call) => call.path.endsWith('/stop'))?.body).toEqual({
    expectedVersion: 5,
  });
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'Danh sách chuỗi');
});

test('a generate conflict refreshes the series before the user retries', async ({ page }) => {
  let current = series;
  let reads = 0;
  const { traffic, dialog } = await openRecurrences(page, {
    [`GET ${base}`]: (route, call) => {
      reads++;
      return answer(200, paged([current], 20))(route, call);
    },
    [`POST ${base}/42/generate`]: (route, call) => {
      if (current.version === 4) {
        current = { ...current, version: 5, generatedCount: 3 };
        return answer(409, null, 'EVENT_VERSION_CONFLICT')(route, call);
      }
      return answer(200, { series: current, eventIds: [224], hasMore: false })(route, call);
    },
  });
  await dialog.getByRole('tab', { name: 'Chuỗi đã tạo (1)' }).click();
  await dialog.getByLabel('Sinh thêm đến ngày: ngày', { exact: true }).fill('01');
  await dialog.getByLabel('Sinh thêm đến ngày: tháng', { exact: true }).fill('03');
  await dialog.getByLabel('Sinh thêm đến ngày: năm', { exact: true }).fill('2027');
  const generate = dialog.getByRole('button', { name: 'Sinh thêm kỳ' });
  await generate.click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Chuỗi vừa được thay đổi ở nơi khác. Danh sách đã tải lại, bạn hãy thử lại.',
  );
  await expect(dialog.getByText('3 kỳ đã sinh')).toBeVisible();
  expect(reads).toBeGreaterThanOrEqual(2);
  await generate.click();
  await expect(dialog.getByRole('link', { name: 'Bản nháp 1', exact: true })).toHaveAttribute(
    'href',
    '/events/224',
  );
  expect(
    traffic.writes.filter((call) => call.path.endsWith('/generate')).map((call) => call.body),
  ).toEqual([
    { expectedVersion: 4, through: '2027-03-01' },
    { expectedVersion: 5, through: '2027-03-01' },
  ]);
});

test('a future-edit conflict reads the series again, keeps what was typed and the next save goes through', async ({
  page,
}) => {
  // L3b: the form used to keep the version it opened with, so every save after a 409 failed again.
  let current = series;
  const { traffic, dialog } = await openRecurrences(page, {
    [`GET ${base}`]: (route, call) => answer(200, paged([current], 20))(route, call),
    [`POST ${base}/42/edit-future`]: (route, call) => {
      if ((call.body as { expectedVersion: number }).expectedVersion !== current.version)
        return answer(409, null, 'EVENT_VERSION_CONFLICT')(route, call);
      current = { ...current, version: current.version + 1, name: 'Họp chi đầu tháng' };
      return answer(200, { series: current, updatedDrafts: 2, preservedOccurrences: 0 })(
        route,
        call,
      );
    },
  });
  await dialog.getByRole('tab', { name: 'Chuỗi đã tạo (1)' }).click();
  await dialog.getByRole('button', { name: 'Sửa các kỳ tương lai' }).click();
  // Someone else changes the series after the form opened.
  current = { ...series, version: 5, description: 'Đổi ở máy khác' };
  await dialog.getByRole('textbox', { name: 'Tên sự kiện' }).fill('Họp chi đầu tháng');
  await dialog.getByLabel('Giờ tổ chức').fill('09:30');
  const save = dialog.getByRole('button', { name: 'Lưu thay đổi' });
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Chuỗi vừa được thay đổi ở nơi khác. Đã tải bản mới nhất',
  );
  // What was typed stays, so the owner only checks it and saves again.
  await expect(dialog.getByRole('textbox', { name: 'Tên sự kiện' })).toHaveValue(
    'Họp chi đầu tháng',
  );
  await expect(dialog.getByLabel('Giờ tổ chức')).toHaveValue('09:30');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(dialog.getByText('Đã cập nhật 2 kỳ, giữ nguyên 0 kỳ.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0);
  expect(
    traffic.writes
      .filter((call) => call.path.endsWith('/edit-future'))
      .map((call) => (call.body as { expectedVersion: number }).expectedVersion),
  ).toEqual([4, 5]);
});

test('a series stopped elsewhere closes the future-edit form and says why', async ({ page }) => {
  let current = series;
  const { traffic, dialog } = await openRecurrences(page, {
    [`GET ${base}`]: (route, call) => answer(200, paged([current], 20))(route, call),
    [`POST ${base}/42/edit-future`]: answer(409, null, 'EVENT_VERSION_CONFLICT'),
  });
  await dialog.getByRole('tab', { name: 'Chuỗi đã tạo (1)' }).click();
  await dialog.getByRole('button', { name: 'Sửa các kỳ tương lai' }).click();
  current = { ...series, version: 5, status: 'STOPPED' };
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(dialog.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0);
  await expect(
    dialog.getByText(
      'Chuỗi này vừa được dừng hoặc không còn trong danh sách, nên không sửa tiếp được.',
    ),
  ).toBeVisible();
  await expect(dialog.getByText('Đã dừng', { exact: true })).toBeVisible();
  expect(traffic.writes.filter((call) => call.path.endsWith('/edit-future'))).toHaveLength(1);
});

test('a failed conflict refresh blocks saving until the current version is loaded', async ({
  page,
}) => {
  let current = series;
  let offline = false;
  const { traffic, dialog } = await openRecurrences(page, {
    [`GET ${base}`]: (route, call) =>
      (offline ? answer(503, null, 'SERVICE_UNAVAILABLE') : answer(200, paged([current], 20)))(
        route,
        call,
      ),
    [`POST ${base}/42/edit-future`]: (route, call) =>
      ((call.body as { expectedVersion: number }).expectedVersion === current.version
        ? answer(200, { series: current, updatedDrafts: 2, preservedOccurrences: 0 })
        : answer(409, null, 'EVENT_VERSION_CONFLICT'))(route, call),
  });
  await dialog.getByRole('tab', { name: 'Chuỗi đã tạo (1)' }).click();
  await dialog.getByRole('button', { name: 'Sửa các kỳ tương lai' }).click();
  current = { ...series, version: 5 };
  offline = true;
  const name = dialog.getByRole('textbox', { name: 'Tên sự kiện' });
  await name.fill('Tên đang sửa');
  const save = dialog.getByRole('button', { name: 'Lưu thay đổi' });
  await save.click();
  const form = dialog.locator('.recurrence-edit');
  const retry = form.getByRole('button', { name: 'Thử lại' });
  await expect(retry).toBeEnabled();
  await expect(save).toBeDisabled();
  await expect(name).toHaveValue('Tên đang sửa');
  offline = false;
  await retry.click();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(dialog.getByText('Đã cập nhật 2 kỳ, giữ nguyên 0 kỳ.')).toBeVisible();
  expect(
    traffic.writes
      .filter((call) => call.path.endsWith('/edit-future'))
      .map((call) => (call.body as { expectedVersion: number }).expectedVersion),
  ).toEqual([4, 5]);
});

test('a member cannot open management of recurring events', async ({ page }) => {
  const traffic = await openEvents(page, 'member', {});
  await expect(page.getByRole('button', { name: 'Sự kiện định kỳ' })).toHaveCount(0);
  expect(traffic.calls.some((call) => call.path.startsWith(base))).toBe(false);
});
