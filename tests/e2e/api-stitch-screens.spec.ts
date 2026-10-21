import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Server mode keeps the Stitch screens: same sidebar, URLs and layouts, filled from the clan API.
 * Reads are replayed from responses recorded on a local H2 backend seeded with fictional people
 * (tests/support/seed-backend-*.mjs), so this suite needs no running backend and no credentials.
 * It checks the FE contract only; live behaviour stays covered by the *-live specs.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);

type Reply = { status: number; body: unknown };
type Account = {
  id: number;
  fullName: string;
  email: string;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
};
type Recording = {
  meta: { recordedAt: string; clan: string; user: Account };
  reads: Record<string, Reply>;
};
const recording = (role: 'owner' | 'member'): Recording =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/api-stitch/${role}.json`, import.meta.url), 'utf8'),
  ) as Recording;

const accessToken = 'stitch-contract-access';
const envelope = (status: number, data: unknown, errorCode?: string) => ({
  status,
  message: status < 400 ? 'Success' : 'Contract fixture',
  ...(errorCode ? { errorCode } : {}),
  data,
});

/** Implementation words, raw error codes and empty values a family member should never read. */
const technicalWords =
  /\b(?:backend|frontend|endpoint|token|json|http|undefined|null|NaN)\b|máy chủ|phiên bản|\[object Object\]/i;
const technicalCodes = /\b(?:BE|FE|API)\b|\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/;

type Write = { method: string; path: string; headers: Record<string, string>; body: unknown };
type Handler = (route: Route, write: Write) => Promise<void>;

/**
 * Event windows carry "now" to the second (from=2026-10-21T15:54:44). The clock is pinned to
 * the recording start, so only the time of day differs; dates and fixed bounds still decide.
 */
const readKey = (key: string) =>
  key.replace(/(\d{4}-\d{2}-\d{2})T(?!00%3A00%3A00)\d{2}%3A\d{2}%3A\d{2}/g, '$1T~');

/** Serve recorded reads; every write must be answered by the test itself. */
async function serve(
  page: Page,
  rec: Recording,
  handlers: Record<string, Handler> = {},
  /** Extra fields in the login answer, e.g. a forged role that must grant nothing. */
  loginExtras: Record<string, unknown> = {},
) {
  const misses: string[] = [];
  const unauthorized: string[] = [];
  const writes: Write[] = [];
  const reads = new Map(Object.entries(rec.reads).map(([key, reply]) => [readKey(key), reply]));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = request.method();
    if (method === 'POST' && path === '/auth/login')
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          accessToken,
          refreshToken: 'stitch-contract-refresh',
          tokenType: 'Bearer',
          expiresIn: 3600,
          user: { ...rec.meta.user, ...loginExtras },
        }),
      });
    if (path === '/auth/logout') return route.fulfill({ status: 200, json: envelope(200, null) });
    if (request.headers().authorization !== `Bearer ${accessToken}`)
      unauthorized.push(`${method} ${path}`);
    if (method !== 'GET') {
      const write = {
        method,
        path,
        headers: request.headers(),
        body: request.postData() ? (request.postDataJSON() as unknown) : null,
      };
      writes.push(write);
      const handler = handlers[`${method} ${path}`];
      if (handler) return handler(route, write);
      return route.fulfill({
        status: 409,
        json: envelope(409, null, 'CONTRACT_WRITE_NOT_EXPECTED'),
      });
    }
    const reply = reads.get(readKey(`${path}${url.search}`));
    if (!reply) {
      misses.push(`${path}${url.search}`);
      return route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
    }
    return route.fulfill({ status: reply.status, json: reply.body });
  });
  return { misses, unauthorized, writes };
}

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    // A refused read is logged by the browser itself; the screen state is asserted instead.
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text()))
      problems.push(message.text());
  });
  return problems;
}

async function signIn(page: Page, rec: Recording) {
  await page.clock.setFixedTime(new Date(rec.meta.recordedAt));
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(rec.meta.user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('StitchContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  // Several readable clans open the chooser once every clan has been checked; a single one is
  // entered directly. Either way the sidebar ends up naming the clan.
  const name = new RegExp(rec.meta.clan);
  const choice = page.locator('dialog[open], .clan-scope').getByRole('button', { name }).first();
  const chosen = page.locator('aside.desktop-sidebar').getByRole('button', { name });
  await expect(choice.or(chosen).first()).toBeVisible({ timeout: 15_000 });
  if (await choice.isVisible()) await choice.click();
  await expect(chosen).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('main h1').first()).toBeVisible();
}

/** In-app navigation: the API session lives in memory, so a reload would sign out by design. */
async function go(page: Page, target: string) {
  await page.evaluate((path) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, target);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('main .workspace-skeleton, main .page-skeleton')).toHaveCount(0, {
    timeout: 15_000,
  });
}

async function expectPlainWords(page: Page, where: string) {
  // Links shown for copying (the member or guest address of the clan page) are content.
  const text = (await page.locator('body').innerText()).replace(/https?:\/\/\S+/g, ' ');
  expect.soft(text.match(technicalWords)?.[0], `${where}: technical wording`).toBeUndefined();
  expect.soft(text.match(technicalCodes)?.[0], `${where}: raw code`).toBeUndefined();
}

const sharedScreens = [
  '/dashboard',
  '/tree',
  '/members',
  '/members/9',
  '/relationships',
  '/family-records?member=9',
  '/family-records?member=9&tab=timeline',
  '/family-records?member=9&tab=sources',
  '/family-records?member=9&tab=changes',
  '/family-records?member=9&tab=privacy',
  '/events',
  '/events/1',
  '/heritage',
  '/heritage/restore',
  '/notifications',
  '/requests',
  '/requests?tab=proposals',
  '/donations',
  '/subscription',
  '/website',
  '/settings/privacy',
  '/account',
];
const ownerScreens = [
  ...sharedScreens,
  '/members/9/edit',
  '/members/new',
  '/family-records?member=9&tab=duplicates',
  '/events/1/edit',
  '/events/new',
  '/requests?tab=queue',
  '/administration',
  '/administration/permissions',
  '/administration/approvals',
  '/administration/activity',
  '/administration/public-page',
];

test('owner: every Stitch screen opens with the clan data in plain words', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  const traffic = await serve(page, rec);
  const problems = watchConsole(page);
  await signIn(page, rec);
  const sidebar = page.locator('aside.desktop-sidebar');
  await expect(sidebar.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toBeVisible();
  for (const screen of ownerScreens) {
    await go(page, screen);
    await expect.soft(page.locator('main h1').first(), screen).toBeVisible();
    await expect.soft(page.locator('main [role="alert"]'), `${screen}: error state`).toHaveCount(0);
    await expectPlainWords(page, screen);
  }
  expect(traffic.misses, 'reads without a recorded reply').toEqual([]);
  expect(traffic.unauthorized, 'reads without the session token').toEqual([]);
  expect(traffic.writes.map((write) => `${write.method} ${write.path}`)).toEqual([]);
  expect(problems).toEqual([]);
});

test('member: the same screens open, while owner tools stay hidden without ownership', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  // A role in the login answer is forged on purpose: it must not unlock anything.
  const traffic = await serve(page, rec, {}, { role: 'CLAN_ADMINISTRATOR' });
  const problems = watchConsole(page);
  await signIn(page, rec);
  const sidebar = page.locator('aside.desktop-sidebar');
  // Ownership comes from the member-list probe (403 here), never from a role name.
  await expect(sidebar.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Thêm thành viên' })).toHaveCount(0);
  for (const screen of sharedScreens) {
    await go(page, screen);
    await expect.soft(page.locator('main h1').first(), screen).toBeVisible();
    await expect.soft(page.locator('main [role="alert"]'), `${screen}: error state`).toHaveCount(0);
    await expectPlainWords(page, screen);
  }
  await go(page, '/family-records?member=9&tab=duplicates');
  await expect(page.getByRole('tab', { name: /Hồ sơ trùng/ })).toHaveCount(0);
  for (const screen of ['/administration', '/administration/permissions']) {
    await go(page, screen);
    await expect(page.getByText('Khu vực dành cho quản trị viên dòng họ')).toBeVisible();
    await expect(page.locator('main form')).toHaveCount(0);
  }
  expect(traffic.misses, 'reads without a recorded reply').toEqual([]);
  expect(traffic.unauthorized, 'reads without the session token').toEqual([]);
  expect(traffic.writes.map((write) => `${write.method} ${write.path}`)).toEqual([]);
  expect(problems).toEqual([]);
});

test('a donation pledge is refused honestly while the receiving bank is unapproved', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  const pledges: Write[] = [];
  const traffic = await serve(page, rec);
  // Registered after the replay, so it answers first; other methods fall back to the replay.
  await page.route('**/api/v1/clans/*/donation-campaigns/*/donations', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    pledges.push({
      method: 'POST',
      path: new URL(route.request().url()).pathname,
      headers: route.request().headers(),
      body: route.request().postDataJSON() as unknown,
    });
    return route.fulfill({
      status: 409,
      json: envelope(409, null, 'DONATION_BANK_POLICY_UNAPPROVED'),
    });
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Số tiền dự định đóng góp').fill('500000');
  await dialog.getByLabel('Lời nhắn (không bắt buộc)').fill('Gia đình góp quỹ khuyến học');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Gửi đăng ký' }).click();
  await expect(dialog.getByText('Đăng ký trực tuyến đang hoàn thiện')).toBeVisible();
  await expect(dialog.getByText(/Chưa có khoản nào được ghi/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Gửi đăng ký' })).toHaveCount(0);
  expect(pledges).toHaveLength(1);
  expect(pledges[0]!.headers['idempotency-key']).toMatch(/^[A-Za-z0-9-]{16,}$/);
  const pledge = pledges[0]!.body as Record<string, unknown>;
  expect(Number(pledge.amount)).toBe(500000);
  expect(pledge).toMatchObject({
    currency: 'VND',
    message: 'Gia đình góp quỹ khuyến học',
    expectedCampaignVersion: expect.any(Number),
    expectedFundAccountVersion: expect.any(Number),
  });
  await expectPlainWords(page, 'donation refusal');
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  // Reopening shows the known state at once instead of inviting another doomed attempt.
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  await expect(
    page.locator('dialog[open]').getByText('Đăng ký trực tuyến đang hoàn thiện'),
  ).toBeVisible();
  await expect(page.locator('dialog[open]').getByLabel('Số tiền dự định đóng góp')).toBeHidden();
  expect(pledges).toHaveLength(1);
  expect(traffic.misses).toEqual([]);
});

test('a report keeps one request id and says the intake channel is being finished', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  const bodies: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    'POST /clans/3/reports': async (route, write) => {
      bodies.push(write.body as Record<string, unknown>);
      await route.fulfill({ status: 503, json: envelope(503, null, 'REPORT_POLICY_UNAVAILABLE') });
    },
  });
  await signIn(page, rec);
  // The member page's "Gửi phản ánh về hồ sơ" opens the form with that person chosen.
  await go(page, '/requests?member=9');
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Gửi phản ánh' })).toBeVisible();
  await dialog
    .getByLabel('Điều bạn thấy chưa đúng')
    .fill('Năm sinh ghi 1972 nhưng phả ký gia đình ghi năm 1971.');
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(dialog.getByText('Gửi phản ánh trực tuyến đang hoàn thiện')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toHaveCount(0);
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({
    target: { type: 'FAMILY_MEMBER', treeId: 3, memberId: 9 },
    reasonCode: expect.any(String),
    description: 'Năm sinh ghi 1972 nhưng phả ký gia đình ghi năm 1971.',
    concernsOwner: false,
  });
  expect(String(bodies[0]!.requestId)).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  await expectPlainWords(page, 'report refusal');
  expect(traffic.misses).toEqual([]);
});

// Guest page states and actions are covered in backend-guest.spec.ts; this only checks wording.
test('guest links say plainly what is not open yet', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ status: 503, json: envelope(503, null, 'WEBSITE_SHARING_UNAVAILABLE') }),
  );
  await page.goto('/families/ho-le-dinh');
  await expect(
    page.getByRole('heading', { name: 'Trang dòng họ chưa mở cho khách' }),
  ).toBeVisible();
  await expectPlainWords(page, 'guest website');
  await page.goto('/public/members/vl-minh');
  await expect(page.getByRole('heading', { name: 'Hồ sơ chia sẻ chưa sẵn sàng' })).toBeVisible();
  await expectPlainWords(page, 'guest member');
});

test('sign-in screens name unfinished options instead of explaining internals', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/v1/**', (route) => route.abort('blockedbyclient'));
  await page.goto('/login');
  await expect(page.getByRole('checkbox', { name: /Ghi nhớ đăng nhập/ })).toBeDisabled();
  await expect(page.locator('.login-options')).toContainText('Đang hoàn thiện');
  await expectPlainWords(page, 'login');
  for (const provider of ['google', 'facebook']) {
    await page.goto(`/login/${provider}`);
    await expect(page.getByRole('status')).toContainText('đang được hoàn thiện');
    await expect(page.getByRole('button', { name: /Tiếp tục với/ })).toBeDisabled();
    await expectPlainWords(page, `login/${provider}`);
  }
  await page.goto('/');
  await page.locator('.home-support-note summary').click();
  await expect(page.locator('.home-support-note p')).toContainText('Đang hoàn thiện');
  await expectPlainWords(page, 'home');
});
