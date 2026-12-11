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

const directory = '/clans/3/anniversaries';
const anniversary = '/clans/3/members/9/anniversaries';
const lunarRow = {
  memberId: 9,
  treeId: 3,
  fullName: 'Lê Đình Hòa',
  avatarUrl: null,
  calendar: 'LUNAR',
  originalDay: 20,
  originalMonth: 12,
  originalLeapMonth: false,
  occurrenceYear: 2026,
  solarDate: '2027-01-27',
  leapMonth: false,
  dayAdjusted: false,
  creationStatus: 'NOT_VISIBLE_OR_NOT_CREATED',
  eventId: null,
  eventStatus: null,
};

async function openDirectory(
  page: Page,
  role: 'owner' | 'member',
  handlers: Record<string, Handler>,
) {
  const rec = recording(role);
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  await go(page, '/events');
  await page.getByRole('button', { name: 'Danh sách ngày giỗ' }).click();
  return { traffic, dialog: page.getByRole('dialog', { name: 'Danh sách ngày giỗ' }) };
}

test('compact rows keep five dates visible and expose filters and pagination in order', async ({
  page,
}, testInfo) => {
  const rows = Array.from({ length: 10 }, (_, index) => ({
    ...lunarRow,
    memberId: 9 + index,
    fullName: index === 1 ? 'Nguyễn Thị Minh An' : `Lê Đình Hòa ${index + 1}`,
    solarDate: `2026-10-${String(12 + index).padStart(2, '0')}`,
    leapMonth: index === 1,
    dayAdjusted: index === 1,
    ...(index === 2 ? { creationStatus: 'CREATED', eventId: 1, eventStatus: 'PUBLISHED' } : {}),
    ...(index === 3 ? { creationStatus: 'CREATED', eventId: 2, eventStatus: 'CANCELLED' } : {}),
    ...(index === 4 ? { creationStatus: 'CREATED', eventId: 3, eventStatus: 'DRAFT' } : {}),
  }));
  const queries: URLSearchParams[] = [];
  const { dialog } = await openDirectory(page, 'owner', {
    [`GET ${directory}`]: (route, call) => {
      if (call.query.get('size') === '1') {
        const total = call.query.has('from') ? 3 : 32;
        return answer(200, {
          ...paged(rows.slice(0, 1), 1),
          totalElements: total,
          totalPages: total,
          last: false,
        })(route, call);
      }
      queries.push(call.query);
      const pageNumber = Number(call.query.get('page'));
      return answer(200, {
        ...paged(pageNumber === 0 ? rows : rows.slice(-1)),
        pageNumber,
        totalElements: 21,
        totalPages: 2,
        last: pageNumber === 1,
      })(route, call);
    },
  });
  const list = dialog.getByRole('list', { name: 'Các kỳ giỗ' });
  const displayedRows = list.getByRole('listitem');
  await expect(displayedRows).toHaveCount(10);
  await expect(displayedRows.first().locator('time')).toHaveText(/12\/10\/2026/);
  await expect(displayedRows.nth(1)).toContainText('kỳ tháng nhuận');
  await expect(displayedRows.nth(1)).toContainText('tháng thiếu, lùi một ngày');
  await expect(
    displayedRows.nth(1).getByRole('link', { name: 'Nguyễn Thị Minh An' }),
  ).toHaveAttribute('href', '/members/10');
  await expect(displayedRows.nth(2).getByText('Đã công bố', { exact: true })).toBeVisible();
  await expect(displayedRows.nth(3).getByText('Đã hủy', { exact: true })).toBeVisible();
  await expect(displayedRows.nth(4).getByText('Bản nháp', { exact: true })).toBeVisible();
  const body = dialog.locator('.api-panel-dialog-body');
  const fifth = (await displayedRows.nth(4).boundingBox())!;
  const area = (await body.boundingBox())!;
  expect(fifth.y + fifth.height).toBeLessThanOrEqual(area.y + area.height);
  expect(await body.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'Danh sách ngày giỗ');
  await dialog.screenshot({ path: testInfo.outputPath('anniversary-directory-1280.png') });

  const year = dialog.getByRole('spinbutton', { name: 'Năm dương lịch' });
  const month = dialog.getByRole('combobox', { name: 'Tháng', exact: true });
  const search = dialog.getByRole('textbox', { name: 'Tìm thành viên' });
  await year.focus();
  await page.keyboard.press('Tab');
  await expect(month).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(search).toBeFocused();
  await dialog.getByRole('button', { name: 'Trang sau' }).click();
  await expect(dialog.getByText('Trang 2/2')).toBeVisible();
  expect(queries.at(-1)?.get('page')).toBe('1');
  await month.selectOption('2');
  await search.fill('Minh An');
  expect(queries.some((query) => query.has('search'))).toBe(false);
  await dialog.getByRole('button', { name: 'Tìm kiếm' }).click();
  await expect.poll(() => queries.at(-1)?.get('search')).toBe('Minh An');
  expect(queries.at(-1)?.get('month')).toBe('2');
  expect(queries.at(-1)?.get('page')).toBe('0');
  await expect(dialog.getByText('Trang 1/2')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await body.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await expectNoSideScroll(page);
});

test('an early solar-year anniversary generates using the prior lunar year', async ({ page }) => {
  const requestYears: string[] = [];
  const { dialog, traffic } = await openDirectory(page, 'owner', {
    [`GET ${directory}`]: (route, call) =>
      answer(200, paged(call.query.get('year') === '2027' ? [lunarRow] : []))(route, call),
    [`GET ${anniversary}`]: (route, call) => {
      requestYears.push(call.query.get('year')!);
      return answer(200, {
        memberId: 9,
        year: 2026,
        treeVersion: 2,
        memberVersion: 3,
        status: 'READY',
        occurrences: [{ solarDate: '2027-01-27', leapMonth: false, dayAdjusted: false }],
      })(route, call);
    },
    [`POST ${anniversary}`]: answer(200, []),
  });
  await dialog.getByRole('spinbutton', { name: 'Năm dương lịch' }).fill('2027');
  await dialog.getByRole('combobox', { name: 'Tháng', exact: true }).selectOption('1');
  await dialog.getByRole('button', { name: 'Tạo bản nháp', exact: true }).click();
  const draft = page.getByRole('dialog', { name: 'Tạo bản nháp giỗ' });
  // The lunar year is named, so 2026 next to a January 2027 date is not read as a mistake.
  await expect(draft.getByText(/kỳ giỗ năm âm lịch 2026 của Lê Đình Hòa\./)).toBeVisible();
  await expect(draft.getByText(/27\/01\/2027/).first()).toBeVisible();
  expect(requestYears).toEqual(['2026']);
  const confirm = draft.getByRole('button', { name: 'Xác nhận tạo bản nháp' });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await confirm.click();
  await expect(draft).toHaveCount(0);
  expect(
    traffic.writes.filter((call) => call.path === anniversary).map((call) => call.body),
  ).toEqual([
    {
      year: 2026,
      name: 'Giỗ Lê Đình Hòa',
      time: '07:30:00',
      expectedTreeVersion: 2,
      expectedMemberVersion: 3,
    },
  ]);
});

test('ordinary members see the permitted directory and can retry an unavailable list', async ({
  page,
}) => {
  let unavailable = true;
  const { dialog, traffic } = await openDirectory(page, 'member', {
    [`GET ${directory}`]: (route, call) => {
      if (call.query.get('size') !== '1' && unavailable)
        return answer(500, null, 'INTERNAL_ERROR')(route, call);
      return answer(200, paged(call.query.get('search') ? [] : [lunarRow]))(route, call);
    },
  });
  const retry = dialog.getByRole('button', { name: 'Thử lại' });
  await expect(retry).toBeVisible();
  unavailable = false;
  await retry.click();
  await expect(dialog.getByText('Chưa có sự kiện được chia sẻ')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tạo bản nháp' })).toHaveCount(0);
  await expect(dialog.getByRole('link', { name: 'Mở sự kiện' })).toHaveCount(0);
  await expect(dialog.getByText('Bản nháp', { exact: true })).toHaveCount(0);
  await dialog.getByRole('textbox', { name: 'Tìm thành viên' }).fill('Không có');
  await dialog.getByRole('button', { name: 'Tìm kiếm' }).click();
  await expect(dialog.getByText('Chưa có ngày giỗ nào trong khoảng này.')).toBeVisible();
  expect(traffic.writes).toEqual([]);
});
