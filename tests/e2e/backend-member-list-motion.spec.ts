import { expect, test, type Page, type Route } from '@playwright/test';
import { chooseMainClan, loginApi, people, stitchContracts } from '../support/stitch-api-fixture';
import { envelope, go, recording, serve, signIn } from '../support/stitch-replay';

/** API-mode UI contracts only. Fixtures never contact a live backend or change shared data. */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Opt-in API-mode UI contracts with fictional fixtures, not live backend evidence.',
);
const capturing = process.env.MEMBER_MOTION_CAPTURE === 'true';
test.use({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'no-preference',
  trace: 'off',
  screenshot: 'off',
  video: capturing ? { mode: 'on', size: { width: 1440, height: 1000 } } : 'off',
});

type Person = {
  id: number;
  fullName: string;
  gender: string;
  lifeStatus: string;
  birthYear: number | null;
  hometown?: string | null;
  avatarUrl?: string | null;
  archived: boolean;
  matchedBy: string;
};
type MotionCall = {
  key: string;
  frames: { transform?: string; translate?: string; opacity?: string }[];
};
type Hold = { promise: Promise<void>; release: () => void };
const deferred = (): Hold => {
  let release = () => {};
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
};

/** Observe real WAAPI requests without substituting or prolonging their animations. */
async function watchRows(page: Page) {
  await page.addInitScript(() => {
    const calls: MotionCall[] = [];
    (window as unknown as { __memberMotion: MotionCall[] }).__memberMotion = calls;
    const native = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (this.matches('[data-list-key]') && this.closest('[data-member-results]')) {
        calls.push({
          key: this.getAttribute('data-list-key')!,
          frames: Array.isArray(keyframes)
            ? keyframes.map((frame) => ({
                ...(frame.transform === undefined ? {} : { transform: String(frame.transform) }),
                ...(frame.translate === undefined ? {} : { translate: String(frame.translate) }),
                ...(frame.opacity === undefined ? {} : { opacity: String(frame.opacity) }),
              }))
            : [],
        });
      }
      return native.call(this, keyframes, options);
    };
  });
}
const motions = (page: Page) =>
  page.evaluate(() => (window as unknown as { __memberMotion: MotionCall[] }).__memberMotion);
const keys = (page: Page) =>
  page
    .locator('[data-member-results] [data-list-key]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-list-key')));
const pending = (page: Page) => page.getByText('Đang cập nhật kết quả…', { exact: true });

function searchResult(content: Person[], size = 20) {
  return {
    content: content.slice(0, size),
    pageNumber: 0,
    pageSize: size,
    totalElements: content.length,
    totalPages: content.length ? Math.ceil(content.length / size) : 0,
    last: content.length <= size,
    scopedTotalElements: content.length,
    completeness: 'SCOPE_COMPLETE',
    graphVersion: null,
    generationDistances: {},
  };
}

/** Holds selected reads until an assertion releases them, including requests superseded by a filter. */
async function searchFixture(page: Page, byTree: Map<number, Person[]>) {
  const calls: URLSearchParams[] = [];
  const trees: number[] = [];
  const holds = new Map<string, Hold>();
  let denied = false;
  await page.route('**/api/v1/family-trees/*/members/search?*', async (route: Route) => {
    const url = new URL(route.request().url());
    const treeId = Number(/family-trees\/(\d+)/.exec(url.pathname)?.[1]);
    const size = Number(url.searchParams.get('size') ?? 20);
    const q = url.searchParams.get('q') ?? '';
    const gender = url.searchParams.get('gender');
    const life = url.searchParams.get('lifeStatus');
    if (size === 20) {
      calls.push(url.searchParams);
      trees.push(treeId);
      const hold = holds.get(q || gender || `tree:${treeId}`);
      if (hold) await hold.promise;
      if (denied) {
        await route
          .fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') })
          .catch(() => {});
        return;
      }
    }
    const rows = (byTree.get(treeId) ?? []).filter(
      (person) =>
        (!gender || person.gender === gender) &&
        (!life || person.lifeStatus === life) &&
        (!q || q === 'giữ nguyên' || person.fullName.toLowerCase().includes(q.toLowerCase())),
    );
    await route.fulfill({ json: envelope(200, searchResult(rows, size)) }).catch(() => {});
  });
  return { calls, trees, holds, deny: () => (denied = true) };
}

async function open(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const rec = recording('owner');
  const people = (
    rec.reads['/family-trees/3/members/search?page=0&size=20']!.body as {
      data: { content: Person[] };
    }
  ).data.content;
  const traffic = await serve(page, rec);
  const searches = await searchFixture(page, new Map([[3, people]]));
  await signIn(page, rec);
  await go(page, '/members');
  await expect(page.locator('.members-table tbody tr')).toHaveCount(people.length);
  return { errors, traffic, searches, people };
}

test('a search longer than 8 words sends its first 8 words, keeps what was typed and says so (V3)', async ({
  page,
}) => {
  const { searches, errors } = await open(page);
  const input = page.getByRole('searchbox', { name: 'Tìm thành viên' });
  const typed = 'Lê Đình Hòa con trai trưởng của cụ Thuận ở làng';
  await input.fill(`‮${typed}`);
  await expect
    .poll(() => searches.calls.at(-1)?.get('q'))
    .toBe('Lê Đình Hòa con trai trưởng của cụ');
  await expect(page.locator('#member-results-hint')).toContainText('Chỉ tìm theo 8 từ đầu');
  await expect(input).toHaveValue(`‮${typed}`);
  // The server refuses more than 8 words; no request ever carries more.
  for (const query of searches.calls)
    expect((query.get('q') ?? '').split(' ').length).toBeLessThanOrEqual(8);
  expect(errors).toEqual([]);
});

test('a delayed filter keeps the previous list and search focus, then moves the surviving rows', async ({
  page,
}) => {
  await watchRows(page);
  const { searches, people, errors } = await open(page);
  expect(await motions(page), 'The first page does not replay a second entrance').toEqual([]);
  const hold = deferred();
  searches.holds.set('Đình', hold);
  const input = page.getByRole('searchbox', { name: 'Tìm thành viên' });
  await input.fill('Đình');
  await expect.poll(() => searches.calls.some((query) => query.get('q') === 'Đình')).toBe(true);
  await expect(pending(page)).toBeVisible();
  await expect(input).toBeFocused();
  await expect(page.locator('.members-table tbody tr')).toHaveCount(people.length);
  await expect(page.locator('.workspace-skeleton')).toHaveCount(0);
  hold.release();
  const result = people.filter((person) => person.fullName.includes('Đình'));
  await expect.poll(() => keys(page)).toEqual(result.map((person) => String(person.id)));
  await expect(pending(page)).toHaveCount(0);
  await expect(input).toBeFocused();
  const calls = await motions(page);
  expect(
    calls.some((call) => call.frames.some((frame) => frame.transform || frame.translate)),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test('clearing a filter reveals returning people and list/grid changes preserve controls and layout', async ({
  page,
}) => {
  await watchRows(page);
  const { people, errors } = await open(page);
  await page.getByRole('combobox', { name: 'Lọc giới tính' }).selectOption('FEMALE');
  const women = people.filter((person) => person.gender === 'FEMALE');
  await expect.poll(() => keys(page)).toEqual(women.map((person) => String(person.id)));
  const before = (await motions(page)).length;
  await page.getByRole('button', { name: 'Đặt lại bộ lọc' }).click();
  await expect.poll(() => keys(page)).toEqual(people.map((person) => String(person.id)));
  const added = (await motions(page)).slice(before);
  expect(added.some((call) => call.frames.some((frame) => frame.opacity === '0'))).toBe(true);
  const grid = page.getByRole('button', { name: 'Hiển thị dạng lưới', exact: true });
  await grid.click();
  await expect(grid).toHaveAttribute('aria-pressed', 'true');
  await expect(grid).toBeFocused();
  await expect.poll(() => keys(page)).toEqual(people.map((person) => String(person.id)));
  await page.getByRole('button', { name: 'Hiển thị dạng danh sách', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Danh sách thành viên gia phả' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('a superseded slow filter cannot replace the latest result or leave old row animations behind', async ({
  page,
}) => {
  await watchRows(page);
  const { searches, people, errors } = await open(page);
  const slow = deferred();
  searches.holds.set('FEMALE', slow);
  const select = page.getByRole('combobox', { name: 'Lọc giới tính' });
  await select.selectOption('FEMALE');
  await expect
    .poll(() => searches.calls.some((query) => query.get('gender') === 'FEMALE'))
    .toBe(true);
  await select.selectOption('MALE');
  const men = people.filter((person) => person.gender === 'MALE');
  await expect.poll(() => keys(page)).toEqual(men.map((person) => String(person.id)));
  slow.release();
  await expect(pending(page)).toHaveCount(0);
  await expect.poll(() => keys(page)).toEqual(men.map((person) => String(person.id)));
  await expect(select).toHaveValue('MALE');
  expect(errors).toEqual([]);
});

test('an unchanged server result does not replay list animation', async ({ page }) => {
  await watchRows(page);
  const { searches, people, errors } = await open(page);
  const before = (await motions(page)).length;
  await page.getByRole('searchbox', { name: 'Tìm thành viên' }).fill('giữ nguyên');
  await expect
    .poll(() => searches.calls.some((query) => query.get('q') === 'giữ nguyên'))
    .toBe(true);
  await expect(pending(page)).toHaveCount(0);
  await expect.poll(() => keys(page)).toEqual(people.map((person) => String(person.id)));
  expect((await motions(page)).slice(before)).toEqual([]);
  expect(errors).toEqual([]);
});

test('reduced motion keeps filtering and view changes immediate without row animations', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchRows(page);
  const { people, errors } = await open(page);
  await page.getByRole('combobox', { name: 'Lọc giới tính' }).selectOption('FEMALE');
  await expect
    .poll(() => keys(page))
    .toEqual(
      people.filter((person) => person.gender === 'FEMALE').map((person) => String(person.id)),
    );
  await page.getByRole('button', { name: 'Hiển thị dạng lưới' }).click();
  await page.getByRole('button', { name: 'Đặt lại bộ lọc' }).click();
  await expect.poll(() => keys(page)).toEqual(people.map((person) => String(person.id)));
  expect(await motions(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('an access denial removes the private result immediately and does not animate it out', async ({
  page,
}) => {
  await watchRows(page);
  const { searches, errors } = await open(page);
  const hold = deferred();
  searches.holds.set('Đình', hold);
  await page.getByRole('searchbox', { name: 'Tìm thành viên' }).fill('Đình');
  await expect.poll(() => searches.calls.some((query) => query.get('q') === 'Đình')).toBe(true);
  searches.deny();
  const before = (await motions(page)).length;
  hold.release();
  await expect(page.locator('[data-member-results] [data-list-key]')).toHaveCount(0);
  await expect(page.getByText('Lê Đình Thuận', { exact: true })).toHaveCount(0);
  await expect(page.locator('main')).toContainText(/chưa có quyền|quyền truy cập|không có quyền/i);
  expect((await motions(page)).slice(before)).toEqual([]);
  expect(errors).toEqual([]);
});

test('changing clans clears the old list while the new scope is loading', async ({ page }) => {
  await watchRows(page);
  const state = await stitchContracts(page);
  const primary: Person[] = people.map((person) => ({
    id: person.id,
    fullName: person.fullName,
    gender: person.gender,
    lifeStatus: person.lifeStatus,
    birthYear: person.birthYear,
    archived: false,
    matchedBy: 'LIST',
  }));
  const next: Person[] = [
    {
      id: 81,
      fullName: 'Trần Văn Hùng',
      gender: 'UNKNOWN',
      lifeStatus: 'UNKNOWN',
      birthYear: null,
      archived: false,
      matchedBy: 'LIST',
    },
  ];
  const searches = await searchFixture(
    page,
    new Map([
      [11, primary],
      [41, next],
    ]),
  );
  await loginApi(page, '/members');
  await chooseMainClan(page);
  await expect.poll(() => keys(page)).toEqual(primary.map((person) => String(person.id)));
  const hold = deferred();
  searches.holds.set('tree:41', hold);
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Nguyễn Đình$/ }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần Một dòng họ khác/ })
    .click();
  await expect.poll(() => searches.trees.includes(41)).toBe(true);
  await expect(page.locator('[data-member-results] [data-list-key]')).toHaveCount(0);
  await expect(page.getByText('Nguyễn Văn Khải', { exact: true })).toHaveCount(0);
  hold.release();
  await expect.poll(() => keys(page)).toEqual(['81']);
  await expect(page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Trần$/ })).toBeVisible();
  expect(state.unknown).toEqual([]);
});

test('demo member list motion with fictional API data', async ({ page }, testInfo) => {
  test.skip(!capturing, 'Capture only when explicitly requested; supports before/after builds.');
  const { errors } = await open(page);
  await page.screenshot({ path: testInfo.outputPath('member-directory.png'), fullPage: true });
  await page.waitForTimeout(500);
  await page.getByRole('combobox', { name: 'Lọc giới tính' }).selectOption('FEMALE');
  await expect(page.locator('.members-table tbody tr')).toHaveCount(8);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Đặt lại bộ lọc' }).click();
  await expect(page.locator('.members-table tbody tr')).toHaveCount(15);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Hiển thị dạng lưới' }).click();
  await page.waitForTimeout(500);
  const input = page.getByRole('searchbox', { name: 'Tìm thành viên' });
  await input.fill('Đình');
  await page.waitForTimeout(900);
  await input.fill('');
  await page.waitForTimeout(900);
  expect(errors).toEqual([]);
});
