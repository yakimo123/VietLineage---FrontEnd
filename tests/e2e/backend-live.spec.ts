import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { expectNoSideScroll, go } from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_BACKEND_LIVE !== 'true',
  'Opt-in only: writes fictional fixtures to the isolated loopback H2 backend and local test SMTP.',
);
// Live credentials/capabilities must not be recorded in Playwright traces or browser captures.
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.setTimeout(120_000);

const backendOrigin = 'http://127.0.0.1:18081';
const mailboxOrigin = 'http://127.0.0.1:18082';
const password = 'OnlyFictionalFe2026!';
const replacementPassword = 'OnlyFictionalReset2026!';
type Tokens = { accessToken: string; refreshToken: string; user: { id: number } };
type Identified = { id: number };
type Named = Identified & { name: string };
type MailboxMessage = { otp?: string; receivedAt?: string | number };

test.beforeAll(async ({ baseURL }) => {
  const ui = new URL(baseURL ?? '');
  if (
    !['http://127.0.0.1:5210', 'http://127.0.0.1:5211'].includes(ui.origin) ||
    ui.username ||
    ui.password ||
    ui.search ||
    ui.hash ||
    !['', '/'].includes(ui.pathname) ||
    new URL(backendOrigin).origin !== 'http://127.0.0.1:18081' ||
    new URL(mailboxOrigin).origin !== 'http://127.0.0.1:18082'
  )
    throw new Error('Live tests require the explicit owned loopback FE/API/test-SMTP ports.');
});

function fixtureEmail() {
  return `fe-${randomUUID().replaceAll('-', '').slice(0, 16)}@example.test`;
}

/** Only fake addresses accepted by the separately owned test-mailbox listener. */
async function mailbox(request: APIRequestContext, email: string): Promise<MailboxMessage> {
  if (!/^fe-[a-z0-9]+@example\.test$/.test(email))
    throw new Error('Refusing to read mail for a non-fixture account.');
  const response = await request.get(`${mailboxOrigin}/otp?email=${encodeURIComponent(email)}`, {
    maxRedirects: 0,
  });
  if (response.status() === 404) return {};
  expect(response.status(), 'Local test mailbox HTTP status').toBe(200);
  return (await response.json()) as MailboxMessage;
}

async function waitForOtp(
  request: APIRequestContext,
  email: string,
  previousReceivedAt?: string | number,
) {
  let result = '';
  await expect
    .poll(
      async () => {
        const current = await mailbox(request, email);
        if (
          !current.otp ||
          !/^\d{6}$/.test(current.otp) ||
          (previousReceivedAt !== undefined && current.receivedAt === previousReceivedAt)
        )
          return false;
        result = current.otp;
        return true;
      },
      { message: 'Await the new OTP in the owned local test mailbox', timeout: 15_000 },
    )
    .toBe(true);
  return result;
}

async function call<T>(
  request: APIRequestContext,
  path: string,
  method: 'GET' | 'POST',
  data?: unknown,
  accessToken?: string,
  expectedStatus = method === 'GET' ? 200 : 201,
): Promise<T> {
  if (!path.startsWith('/') || path.startsWith('//') || /[\\#\r\n]/.test(path))
    throw new Error('Unsafe live API test path.');
  const response = await request.fetch(`${backendOrigin}/api/v1${path}`, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    maxRedirects: 0,
  });
  // Never attach raw response bodies: login/OTP responses can contain capabilities.
  expect(response.status(), `${method} ${path} HTTP status`).toBe(expectedStatus);
  const envelope = (await response.json()) as { data: T };
  return envelope.data;
}

async function apiLogin(request: APIRequestContext, email: string, value = password) {
  return call<Tokens>(request, '/auth/login', 'POST', { email, password: value }, undefined, 200);
}

async function apiAccount(request: APIRequestContext, email: string) {
  await call(request, '/auth/register', 'POST', {
    fullName: 'Tài khoản kiểm thử FE riêng tư',
    email,
    password,
  });
  const otp = await waitForOtp(request, email);
  await call(request, '/auth/verify-email', 'POST', { email, otp }, undefined, 200);
  return apiLogin(request, email);
}

async function uiLogin(page: Page, email: string, clan?: string, value = password) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(value);
  const completion = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/auth/login' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  const response = await completion;
  expect(response.status(), 'Real UI login HTTP status').toBe(200);
  const envelope = (await response.json()) as { data: Tokens };
  // Server accounts land on the Stitch dashboard; a new account first sees the clan choice.
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('main h1').first()).toBeVisible();
  if (clan) {
    // Several readable clans open the chooser; a single one is entered directly.
    const name = new RegExp(clan);
    const choice = page.locator('dialog[open], .clan-scope').getByRole('button', { name }).first();
    const chosen = page.locator('aside.desktop-sidebar').getByRole('button', { name });
    await expect(choice.or(chosen).first()).toBeVisible({ timeout: 20_000 });
    if (await choice.isVisible()) await choice.click();
    await expect(chosen).toBeVisible();
  }
  return envelope.data;
}

async function assertNoPersistedTokens(page: Page, tokens: Tokens) {
  // Return booleans only so an assertion failure never prints a live test JWT.
  const clean = await page.evaluate(
    ({ accessToken, refreshToken }) => {
      const stored = JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } });
      return (
        !stored.includes(accessToken) &&
        !stored.includes(refreshToken) &&
        !location.href.includes(accessToken) &&
        !location.href.includes(refreshToken)
      );
    },
    { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken },
  );
  expect(clean, 'Live API credentials are not persisted or placed in URL').toBe(true);
}

const year = (value: number) => ({
  calendar: 'SOLAR',
  precision: 'YEAR',
  qualifier: 'EXACT',
  year: value,
});

test('live UI signup/OTP/login opens real multi-tree genealogy with historic spouses, precise parentage and denied outsider', async ({
  page,
  request,
}) => {
  const email = fixtureEmail();
  const suffix = email.slice(3, 15);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/register');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Chủ gia phả kiểm thử FE');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(password);
  await page.locator('#register-terms').check();
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kiểm tra hộp thư của bạn' })).toBeVisible();
  const otp = await waitForOtp(request, email);
  await page.getByRole('link', { name: 'Tiếp tục xác minh email', exact: true }).click();
  await page.getByLabel('Địa chỉ email đã đăng ký').fill(email);
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Email đã được xác minh' })).toBeVisible();

  // Setup is ordinary authenticated HTTP after real registration and emailed OTP, never SQL.
  const owner = await apiLogin(request, email);
  const clan = await call<Named>(
    request,
    '/clans',
    'POST',
    { name: `Họ kiểm thử ${suffix}`, code: `FE-${suffix}` },
    owner.accessToken,
  );
  const tree = await call<Named>(
    request,
    '/family-trees',
    'POST',
    { clanId: clan.id, name: `Gia phả chính ${suffix}` },
    owner.accessToken,
  );
  const maternalClan = await call<Named>(
    request,
    '/clans',
    'POST',
    { name: `Họ bên ngoại ${suffix}`, code: `EXT-${suffix}` },
    owner.accessToken,
  );
  const maternalTree = await call<Named>(
    request,
    '/family-trees',
    'POST',
    { clanId: maternalClan.id, name: `Gia phả bên ngoại ${suffix}` },
    owner.accessToken,
  );
  async function person(
    fullName: string,
    gender: string,
    birthYear: number,
    extra: object = {},
    familyTreeId = tree.id,
  ) {
    return call<Identified>(
      request,
      '/family-members',
      'POST',
      {
        familyTreeId,
        fullName,
        gender,
        birthDate: year(birthYear),
        lifeStatus: 'ALIVE',
        visibility: 'MEMBERS_ONLY',
        ...extra,
      },
      owner.accessToken,
    );
  }
  const father = await person('Nguyễn Văn Khải kiểm thử', 'MALE', 1940, {
    biography: 'Tư liệu giả chỉ ghi năm sinh; không tự suy ra ngày tháng.',
    hometown: 'Quảng Nam',
  });
  const formerWife = await person('Trần Thị Ngọc kiểm thử', 'FEMALE', 1945, {
    lifeStatus: 'DECEASED',
    deathDate: year(2015),
  });
  const wife = await person('Lê Thị Lan kiểm thử', 'FEMALE', 1950);
  const firstChild = await person('Nguyễn Minh Quân kiểm thử', 'MALE', 1970);
  const secondChild = await person('Nguyễn Gia Bảo kiểm thử', 'MALE', 1993);
  await person('Trần Văn Phúc nhánh ngoại', 'MALE', 1960, {}, maternalTree.id);
  async function relationship(
    fromMemberId: number,
    toMemberId: number,
    relationshipType: string,
    extra: object,
  ) {
    return call<Identified>(
      request,
      `/family-trees/${tree.id}/relationships`,
      'POST',
      {
        fromMemberId,
        toMemberId,
        relationshipType,
        sourceNote: 'Nguồn giả được tạo cho kiểm thử FE/BE trên H2 riêng.',
        ...extra,
      },
      owner.accessToken,
    );
  }
  await relationship(father.id, formerWife.id, 'SPOUSE', {
    partnershipState: 'DIVORCED',
    episode: 'Hôn phối trước',
    validFrom: year(1965),
    validUntil: year(1990),
  });
  await relationship(father.id, wife.id, 'SPOUSE', {
    partnershipState: 'ACTIVE',
    episode: 'Hôn phối hiện tại',
    validFrom: year(1992),
  });
  await relationship(father.id, firstChild.id, 'PARENT_CHILD', {
    parentageKind: 'BIOLOGICAL',
    parentRole: 'FATHER',
  });
  await relationship(formerWife.id, firstChild.id, 'PARENT_CHILD', {
    parentageKind: 'BIOLOGICAL',
    parentRole: 'MOTHER',
  });
  await relationship(father.id, secondChild.id, 'PARENT_CHILD', {
    parentageKind: 'BIOLOGICAL',
    parentRole: 'FATHER',
  });
  await relationship(wife.id, secondChild.id, 'PARENT_CHILD', {
    parentageKind: 'BIOLOGICAL',
    parentRole: 'MOTHER',
  });

  const browserOwner = await uiLogin(page, email, clan.name);
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(5);
  await expect(page.locator('.tree-marriage-line')).toHaveCount(2);
  await expect(page.locator('.tree-marriage-line.is-ended')).toHaveCount(1);
  // Each child shows its own mother: one father, two marriages, never flattened to one spouse.
  const family = page.locator('.genealogy-member-panel');
  await page.locator('.api-tree-person').filter({ hasText: 'Nguyễn Minh Quân kiểm thử' }).click();
  await expect(
    family.getByRole('button', { name: 'Trần Thị Ngọc kiểm thử', exact: true }),
  ).toBeVisible();
  await expect(
    family.getByRole('button', { name: 'Lê Thị Lan kiểm thử', exact: true }),
  ).toHaveCount(0);
  // A card click also opens its action menu; close it before choosing the next card.
  await page.keyboard.press('Escape');
  await expect(page.locator('.tree-member-menu')).toHaveCount(0);
  await page.locator('.api-tree-person').filter({ hasText: 'Nguyễn Gia Bảo kiểm thử' }).click();
  await expect(
    family.getByRole('button', { name: 'Lê Thị Lan kiểm thử', exact: true }),
  ).toBeVisible();
  await expect(
    family.getByRole('button', { name: 'Trần Thị Ngọc kiểm thử', exact: true }),
  ).toHaveCount(0);
  await expectNoSideScroll(page);
  // A year stays a year: nothing invents a day or month.
  await go(page, `/members/${father.id}`);
  await expect(page.locator('main')).toContainText('Năm 1940');
  await expect(page.locator('main')).not.toContainText('01/01/1940');
  await go(page, `/members/${formerWife.id}`);
  await expect(page.locator('main')).toContainText('Năm 2015');
  await go(page, '/relationships');
  for (const [label, name] of [
    ['Người thứ nhất', 'Nguyễn Minh Quân kiểm thử'],
    ['Người thứ hai', 'Nguyễn Gia Bảo kiểm thử'],
  ] as const) {
    const picker = page.getByRole('combobox', { name: label, exact: true });
    await picker.click();
    await picker.fill(name);
    await page.getByRole('option', { name: new RegExp(name) }).click();
  }
  await page.getByRole('button', { name: 'Tìm quan hệ', exact: true }).click();
  await expect(page.locator('.relationship-conclusion')).toContainText(/cùng/i);
  await expect(
    page
      .locator('.relationship-comparison-person')
      .filter({ hasText: 'Nguyễn Minh Quân kiểm thử' }),
  ).toContainText('Trần Thị Ngọc kiểm thử');
  // The other clan shows only its own tree.
  await page.locator('.desktop-sidebar .clan-switcher').click();
  await page
    .getByRole('dialog', { name: 'Chọn dòng họ', exact: true })
    .getByRole('button', { name: new RegExp(maternalClan.name) })
    .click();
  await go(page, '/tree');
  await expect(page.locator('.api-tree-person')).toHaveCount(1);
  await expect(page.locator('.api-tree-person')).toContainText('Trần Văn Phúc nhánh ngoại');
  await expect(page.getByText('Nguyễn Văn Khải kiểm thử', { exact: true })).toHaveCount(0);
  await assertNoPersistedTokens(page, browserOwner);

  const outsiderEmail = fixtureEmail();
  const outsider = await apiAccount(request, outsiderEmail);
  for (const path of [
    `/family-trees/${tree.id}/graph`,
    `/family-members/${father.id}`,
    `/family-trees/${tree.id}/kinship?fromMemberId=${firstChild.id}&toMemberId=${secondChild.id}`,
  ]) {
    const denied = await request.get(`${backendOrigin}/api/v1${path}`, {
      headers: { Authorization: `Bearer ${outsider.accessToken}` },
      maxRedirects: 0,
    });
    expect(
      [403, 404].includes(denied.status()),
      'Real outsider cannot read private genealogy',
    ).toBe(true);
  }
  await page.locator('aside.desktop-sidebar').getByRole('button', { name: 'Đăng xuất' }).click();
  const browserOutsider = await uiLogin(page, outsiderEmail);
  for (const path of ['/tree', `/members/${father.id}`, '/members']) {
    await go(page, path);
    await expect(page.locator('.api-tree-person')).toHaveCount(0);
    await expect(page.getByText('Nguyễn Văn Khải kiểm thử', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Trần Thị Ngọc kiểm thử', { exact: true })).toHaveCount(0);
  }
  await assertNoPersistedTokens(page, browserOutsider);
});

test('live UI email-OTP recovery changes actual password and real refresh rotates/revokes tokens', async ({
  page,
  request,
}) => {
  const email = fixtureEmail();
  const initial = await apiAccount(request, email);
  const beforeRecovery = await mailbox(request, email);
  await page.goto('/forgot-password');
  await page.getByLabel('Địa chỉ email đã đăng ký').fill(email);
  await page.getByRole('button', { name: 'Gửi mã khôi phục', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Xác minh mã khôi phục' })).toBeVisible();
  const otp = await waitForOtp(request, email, beforeRecovery.receivedAt);
  await page.getByLabel('Mã xác minh 6 chữ số').fill(otp);
  await page.getByRole('button', { name: 'Xác nhận mã khôi phục', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tạo mật khẩu mới' })).toBeVisible();
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(replacementPassword);
  await page.getByLabel('Xác nhận mật khẩu mới', { exact: true }).fill(replacementPassword);
  await page.getByRole('button', { name: 'Cập nhật mật khẩu', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đã cập nhật mật khẩu' })).toBeVisible();
  const oldLogin = await request.post(`${backendOrigin}/api/v1/auth/login`, {
    data: { email, password },
    maxRedirects: 0,
  });
  expect(oldLogin.status(), 'Old password is rejected by the real backend').toBe(401);
  const previousRefresh = await request.post(`${backendOrigin}/api/v1/auth/refresh`, {
    data: { refreshToken: initial.refreshToken },
    maxRedirects: 0,
  });
  expect(
    [401, 403].includes(previousRefresh.status()),
    'Password recovery revokes prior refresh credentials',
  ).toBe(true);
  const browserSession = await uiLogin(page, email, undefined, replacementPassword);
  const fresh = await apiLogin(request, email, replacementPassword);
  const rotated = await call<{ accessToken: string; refreshToken: string }>(
    request,
    '/auth/refresh',
    'POST',
    { refreshToken: fresh.refreshToken },
    undefined,
    200,
  );
  expect(
    rotated.refreshToken !== fresh.refreshToken,
    'Refresh token rotates on the actual backend',
  ).toBe(true);
  await call(
    request,
    '/auth/logout',
    'POST',
    { refreshToken: rotated.refreshToken },
    undefined,
    200,
  );
  const revoked = await request.post(`${backendOrigin}/api/v1/auth/refresh`, {
    data: { refreshToken: rotated.refreshToken },
    maxRedirects: 0,
  });
  expect(
    [401, 403].includes(revoked.status()),
    'Logged-out refresh credential cannot be reused',
  ).toBe(true);
  await assertNoPersistedTokens(page, browserSession);
});
