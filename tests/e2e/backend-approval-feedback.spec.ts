import { expect, test, type Page } from '@playwright/test';
import { chooseMainClan, loginApi, stitchContracts } from '../support/stitch-api-fixture';
import {
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';

/** Every read/write is intercepted; these tests never write to a live backend. */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Opt-in API-mode UI contracts with fictional fixtures, not live backend evidence.',
);
const capturing = process.env.PHASE2_CAPTURE === 'true';
test.use({
  viewport: { width: 1440, height: 1100 },
  reducedMotion: 'no-preference',
  video: capturing ? { mode: 'on', size: { width: 1440, height: 1100 } } : 'off',
});

type Proposal = {
  id: number;
  version: number;
  treeId: number;
  proposerId: number;
  action: 'PATCH_MEMBER';
  title: string;
  description: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DRAFT';
  payloadJson: null;
};
type Hold = { promise: Promise<void>; release: () => void };
type MotionCall = { key: string; frames: Record<string, string>[] };
const deferred = (): Hold => {
  let release = () => {};
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
};
const proposal = (id: number, treeId = 3): Proposal => ({
  id,
  treeId,
  version: 2,
  proposerId: 2,
  action: 'PATCH_MEMBER',
  title: `Bổ sung quê quán ${id}`,
  description: 'Đối chiếu sổ gia đình thử nghiệm.',
  status: 'PENDING',
  payloadJson: null,
});
const rows = (page: Page) => page.locator('[data-approval-results] [data-list-key]');
const keys = (page: Page) =>
  rows(page).evaluateAll((items) => items.map((item) => item.getAttribute('data-list-key')));
const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __approvalMotion: MotionCall[] }).__approvalMotion);

/** Observe the actual WAAPI requests, without replacing their timing or effects. */
async function watchRows(page: Page) {
  await page.addInitScript(() => {
    const calls: MotionCall[] = [];
    (window as unknown as { __approvalMotion: MotionCall[] }).__approvalMotion = calls;
    const native = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (
        this.matches('[data-list-key]') &&
        this.closest('[data-approval-results]') &&
        Array.isArray(keyframes) &&
        keyframes.some((frame) => frame.translate !== undefined || frame.boxShadow !== undefined)
      ) {
        calls.push({
          key: this.getAttribute('data-list-key')!,
          frames: Array.isArray(keyframes)
            ? keyframes.map((frame) =>
                Object.fromEntries(
                  Object.entries(frame).map(([property, value]) => [property, String(value)]),
                ),
              )
            : [],
        });
      }
      return native.call(this, keyframes, options);
    };
  });
}

async function open(page: Page, count = 3, unavailable = false) {
  const errors = watchConsole(page);
  const rec = recording('owner');
  const state: {
    rows: Proposal[];
    reads: number;
    detailReads: { id: number; version: number }[];
    reviewHold?: Hold;
    readHold?: Hold;
    failure?: { status: number; code: string };
    responseOverride?: Partial<Proposal>;
    denied: boolean;
  } = {
    rows: Array.from({ length: count }, (_, index) => proposal(101 + index)),
    reads: 0,
    detailReads: [],
    denied: false,
  };
  const handlers: Record<string, Handler> = {
    'GET /family-trees/3/proposals': async (route) => {
      state.reads += 1;
      await state.readHold?.promise;
      await route.fulfill({
        status: state.denied ? 403 : 200,
        json: state.denied
          ? envelope(403, null, 'ACCESS_DENIED')
          : envelope(200, paged(state.rows, 100)),
      });
    },
  };
  if (unavailable) {
    Object.assign(state.rows[0]!, { targetId: 9 });
    handlers['GET /family-members/9'] = (route) =>
      route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
  }
  for (const initial of state.rows) {
    handlers[`GET /family-trees/3/proposals/${initial.id}`] = async (route) => {
      const current = state.rows.find((row) => row.id === initial.id)!;
      state.detailReads.push({ id: current.id, version: current.version });
      await route.fulfill({
        json: envelope(200, {
          ...current,
          payloadJson: JSON.stringify({ hometown: `Quê quán thử ${current.version}` }),
        }),
      });
    };
    handlers[`POST /family-trees/3/proposals/${initial.id}/review`] = async (route, call) => {
      await state.reviewHold?.promise;
      if (state.failure) {
        await route.fulfill({
          status: state.failure.status,
          json: envelope(state.failure.status, null, state.failure.code),
        });
        return;
      }
      const body = call.body as { decision: 'APPROVED' | 'REJECTED' | 'REQUEST_CHANGES' };
      const current = state.rows.find((row) => row.id === initial.id)!;
      const result: Proposal = {
        ...current,
        version: current.version + 1,
        status: body.decision === 'REQUEST_CHANGES' ? 'DRAFT' : body.decision,
      };
      state.rows = state.rows.map((row) => (row.id === result.id ? result : row));
      await route.fulfill({ json: envelope(200, { ...result, ...state.responseOverride }) });
    };
  }
  const traffic = await serve(page, rec, handlers);
  await signIn(page, rec);
  await go(page, '/administration/approvals');
  await expect(page.locator('.admin-proposal-list > .admin-proposal')).toHaveCount(count);
  await expect(page.locator('.admin-proposal .workspace-skeleton')).toHaveCount(0);
  return { state, traffic, errors };
}

test('processing center switches between reports and proposals without changing hook order', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/clans/*/reports?*', (route) =>
    route.fulfill({ json: envelope(200, paged([], 12)) }),
  );
  await open(page);
  const tabs = page.getByRole('tablist', { name: 'Loại xử lý' });
  for (let pass = 0; pass < 2; pass += 1) {
    await tabs.getByRole('tab', { name: /^Phản ánh/ }).click();
    await expect(page.getByRole('heading', { name: 'Trung tâm xử lý', exact: true })).toBeVisible();
    await expect(
      page.getByText('Chưa có phản ánh trong trang này.', { exact: true }),
    ).toBeVisible();
    await tabs.getByRole('tab', { name: /^Đề xuất thay đổi/ }).click();
    await expect(rows(page)).toHaveCount(3);
  }
  expect(errors).toEqual([]);
});

async function decide(page: Page, decision: 'approve' | 'reject' = 'approve') {
  const first = page.locator('.admin-proposal-list > .admin-proposal').first();
  await first.scrollIntoViewIfNeeded();
  await first
    .getByRole('button', { name: decision === 'approve' ? 'Phê duyệt' : 'Từ chối', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: decision === 'approve' ? 'Xác nhận phê duyệt' : 'Từ chối đề xuất',
    exact: true,
  });
  await dialog.getByRole('textbox').fill('Đã đối chiếu nguồn tư liệu trong sổ gia đình.');
  await dialog.getByRole('checkbox').check();
  await dialog
    .getByRole('button', {
      name: decision === 'approve' ? 'Xác nhận phê duyệt' : 'Xác nhận từ chối',
      exact: true,
    })
    .click();
  return dialog;
}

test('unavailable profile prevents approval without disabling feedback', async ({ page }) => {
  const { traffic } = await open(page, 1, true);
  const row = rows(page).first();
  await expect(row.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Phê duyệt', exact: true })).toBeDisabled();
  await expect(row.getByRole('button', { name: 'Từ chối', exact: true })).toBeEnabled();
  expect(traffic.writes).toEqual([]);
});

test('a delayed confirmed review removes the pending row and moves visible survivors in a long list', async ({
  page,
}) => {
  await watchRows(page);
  const { state, traffic, errors } = await open(page, 32);
  expect(await calls(page)).toEqual([]);
  const review = deferred();
  const refresh = deferred();
  state.reviewHold = review;
  state.readHold = refresh;
  await rows(page)
    .nth(1)
    .evaluate((element) => element.setAttribute('data-same-card', 'survivor'));
  const dialog = await decide(page);
  await expect(dialog.getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled();
  await expect(rows(page)).toHaveCount(32);
  await expect(page.locator('.admin-feedback')).toHaveCount(0);
  expect(await calls(page)).toEqual([]);
  review.release();
  await expect(page.locator('.admin-feedback')).toContainText('Đã duyệt đề xuất');
  await expect(page.locator('[data-approval-results]')).toHaveAttribute('aria-busy', 'true');
  await expect(rows(page)).toHaveCount(32);
  await expect(page.getByRole('tab', { name: /^Chờ duyệt/ })).toBeFocused();
  expect(await calls(page)).toEqual([]);
  refresh.release();
  await expect(rows(page)).toHaveCount(31);
  await expect(page.locator('#proposal-101')).toHaveCount(0);
  await expect(page.locator('#proposal-102')).toHaveAttribute('data-same-card', 'survivor');
  await expect(page.getByRole('tab', { name: /^Chờ duyệt/ })).toContainText('31');
  await expect
    .poll(async () =>
      (await calls(page)).some(
        (call) => call.key === '102' && call.frames.some((frame) => frame.translate),
      ),
    )
    .toBe(true);
  expect(traffic.writes[0]?.body).toMatchObject({
    expectedVersion: 2,
    decision: 'APPROVED',
    comment: 'Đã đối chiếu nguồn tư liệu trong sổ gia đình.',
  });
  expect(traffic.misses).toEqual([]);
  expect(errors).toEqual([]);
});

for (const failure of [
  { status: 500, code: 'INTERNAL_SERVER_ERROR' },
  { status: 409, code: 'PROPOSAL_VERSION_CONFLICT' },
]) {
  test(`${failure.status} keeps the review reason and confirmation without claiming success`, async ({
    page,
  }) => {
    await watchRows(page);
    const { state, errors } = await open(page);
    const readsBeforeReview = state.reads;
    state.failure = failure;
    const dialog = await decide(page, 'reject');
    // Round 7, P1-5: the server keeps no reason for the sender to read yet; say so, not promise it.
    await expect(dialog).toContainText('Người gửi chưa xem được lý do này ở bản hiện tại.');
    await expect(dialog.getByRole('textbox')).toHaveValue(
      'Đã đối chiếu nguồn tư liệu trong sổ gia đình.',
    );
    await expect(dialog.getByRole('checkbox')).toBeChecked();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(page.locator('.admin-feedback')).toHaveCount(0);
    await expect(rows(page)).toHaveCount(3);
    expect(state.reads, 'A refused review must not refresh the proposal list').toBe(
      readsBeforeReview,
    );
    expect(await calls(page)).toEqual([]);
    if (failure.status === 409) {
      await page
        .locator('#proposal-101')
        .evaluate((element) => element.setAttribute('data-same-card', 'yes'));
      state.rows[0] = { ...state.rows[0]!, version: 4 };
      await dialog.getByRole('button', { name: 'Tải lại danh sách', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect
        .poll(() => state.detailReads.some((read) => read.id === 101 && read.version === 4))
        .toBe(true);
      await expect(page.locator('#proposal-101')).toHaveAttribute('data-same-card', 'yes');
      await expect(page.locator('#proposal-101')).toContainText('Quê quán thử 4');
      expect(await calls(page)).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

test('the returned processed status appears in its tab after the pending read settles', async ({
  page,
}) => {
  await watchRows(page);
  const { state, errors } = await open(page);
  const refresh = deferred();
  state.readHold = refresh;
  await decide(page);
  await expect(page.locator('.admin-feedback .saved-mark')).toHaveCount(1);
  await page.getByRole('tab', { name: /^Đã duyệt/ }).click();
  await expect(rows(page)).toHaveCount(0);
  expect(await calls(page)).toEqual([]);
  refresh.release();
  await expect(page.locator('#proposal-101')).toContainText('Đã duyệt và áp dụng vào gia phả');
  await expect(
    page.locator('#proposal-101').getByRole('button', { name: 'Phê duyệt' }),
  ).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /^Đã duyệt/ })).toContainText('1');
  await expect
    .poll(() => state.detailReads.some((read) => read.id === 101 && read.version === 3))
    .toBe(true);
  await expect
    .poll(async () =>
      (await calls(page)).some(
        (call) => call.key === '101' && call.frames.some((frame) => frame.boxShadow !== undefined),
      ),
    )
    .toBe(true);
  const confirmedCount = (await calls(page)).filter((call) =>
    call.frames.some((frame) => frame.boxShadow !== undefined),
  ).length;
  await page.getByRole('tab', { name: /^Chờ duyệt/ }).click();
  await page.getByRole('tab', { name: /^Đã duyệt/ }).click();
  await expect(page.locator('#proposal-101')).toBeVisible();
  expect(
    (await calls(page)).filter((call) =>
      call.frames.some((frame) => frame.boxShadow !== undefined),
    ),
  ).toHaveLength(confirmedCount);
  expect(errors).toEqual([]);
});

test('a mismatched review response leaves the reason open and does not flash a guessed row', async ({
  page,
}) => {
  await watchRows(page);
  const { state, errors } = await open(page);
  const readsBeforeReview = state.reads;
  state.responseOverride = { id: 102, status: 'PENDING' };
  const dialog = await decide(page);
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveValue(
    'Đã đối chiếu nguồn tư liệu trong sổ gia đình.',
  );
  await expect(rows(page)).toHaveCount(3);
  await expect(page.locator('.admin-feedback')).toHaveCount(0);
  expect(state.reads, 'A mismatched review response must not refresh the proposal list').toBe(
    readsBeforeReview,
  );
  expect(await calls(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('an access denial after review removes private rows and feedback with no retained exit', async ({
  page,
}) => {
  await watchRows(page);
  const { state, errors } = await open(page);
  const refresh = deferred();
  state.readHold = refresh;
  await decide(page);
  await expect(page.locator('.admin-feedback')).toBeVisible();
  state.denied = true;
  const before = (await calls(page)).length;
  refresh.release();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Bổ sung quê quán 101');
  await expect(page.locator('.admin-feedback')).toHaveCount(0);
  await expect(page.locator('main')).toContainText(/chưa có quyền|quyền truy cập|không có quyền/i);
  expect((await calls(page)).slice(before)).toEqual([]);
  expect(errors).toEqual([]);
});

test('changing clans clears private proposals while the new scope read is pending', async ({
  page,
}) => {
  await watchRows(page);
  const state = await stitchContracts(page, true);
  await page.route('**/api/v1/clans/*/reports?*', (route) =>
    route.fulfill({ json: envelope(200, paged([], 12)) }),
  );
  const next = deferred();
  let nextStarted = false;
  await page.route('**/api/v1/family-trees/*/proposals?*', async (route) => {
    const treeId = Number(/family-trees\/(\d+)/.exec(route.request().url())?.[1]);
    if (treeId === 41) {
      nextStarted = true;
      await next.promise;
    }
    await route.fulfill({
      json: envelope(
        200,
        paged([{ ...proposal(treeId === 11 ? 701 : 801, treeId), payloadJson: '{}' }], 100),
      ),
    });
  });
  await loginApi(page, '/administration/approvals');
  await chooseMainClan(page);
  await expect.poll(() => keys(page)).toEqual(['701']);
  await page.getByRole('button', { name: /^Dòng họ đang xem Dòng họ Nguyễn Đình$/ }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: /Dòng họ Trần Một dòng họ khác/ })
    .click();
  await expect.poll(() => nextStarted).toBe(true);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Bổ sung quê quán 701');
  next.release();
  await expect.poll(() => keys(page)).toEqual(['801']);
  expect(await calls(page)).toEqual([]);
  expect(state.unknown).toEqual([]);
});

test('reduced motion keeps confirmed review and focus feedback immediate without row effects', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchRows(page);
  const { errors } = await open(page);
  await decide(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole('tab', { name: /^Chờ duyệt/ })).toBeFocused();
  await page.getByRole('tab', { name: /^Đã duyệt/ }).click();
  await expect(page.locator('#proposal-101')).toContainText('Đã duyệt và áp dụng vào gia phả');
  expect(await calls(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('demo approval feedback with fictional API data', async ({ page }, testInfo) => {
  test.skip(
    !capturing,
    'Capture only when requested; the same scenario works on before/after builds.',
  );
  const { state, errors } = await open(page);
  const cards = page.locator('.admin-proposal-list > .admin-proposal');
  await page.screenshot({ path: testInfo.outputPath('approval-pending.png'), fullPage: true });
  await page.waitForTimeout(600);
  const review = deferred();
  const refresh = deferred();
  state.reviewHold = review;
  state.readHold = refresh;
  const dialog = await decide(page);
  await expect(dialog.getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled();
  await page.waitForTimeout(600);
  review.release();
  await expect(page.locator('.admin-feedback')).toContainText('Đã duyệt đề xuất');
  await expect(cards).toHaveCount(3);
  await page.waitForTimeout(600);
  refresh.release();
  await expect(cards).toHaveCount(2);
  await page.waitForTimeout(900);
  await page.screenshot({
    path: testInfo.outputPath('approval-updated-queue.png'),
    fullPage: true,
  });
  await page.getByRole('tab', { name: /^Đã duyệt/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Đã duyệt và áp dụng vào gia phả');
  await page.waitForTimeout(700);
  await page.screenshot({ path: testInfo.outputPath('approval-reviewed.png'), fullPage: true });
  expect(errors).toEqual([]);
});
