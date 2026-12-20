import { expect, test, type Page } from '@playwright/test';
import { websiteThemes } from '../support/website-themes';
import {
  answer,
  envelope,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  technicalWords,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode console contracts with intercepted answers; not live backend evidence.',
);
test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

const stamp = '2026-10-30T09:15:00';

test('platform admin creates, edits and disables a website theme', async ({ page }, testInfo) => {
  let theme = { ...websiteThemes[1]!, id: 7, code: 'TEST_THEME', name: 'Theme thử', version: 0 };
  const { traffic } = await openConsole(page, {
    'GET /admin/website-themes': (route) =>
      route.fulfill({ status: 200, json: envelope(200, paged([websiteThemes[0]!, theme], 20)) }),
    'GET /admin/website-themes/7': (route) =>
      route.fulfill({ status: 200, json: envelope(200, theme) }),
    'GET /admin/website-themes/1': answer(200, websiteThemes[0]!),
    'POST /admin/website-themes': (route, call) => {
      theme = { ...theme, ...(call.body as typeof theme), id: 7, version: 0 };
      return route.fulfill({ status: 201, json: envelope(201, theme) });
    },
    'PATCH /admin/website-themes/7': (route, call) => {
      expect(call.body).not.toHaveProperty('code');
      expect(call.body).toMatchObject({ version: theme.version });
      theme = { ...theme, ...(call.body as typeof theme), version: theme.version + 1 };
      return route.fulfill({ status: 200, json: envelope(200, theme) });
    },
  });
  await page.getByRole('tab', { name: 'Mẫu trang dòng họ', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Danh sách theme website' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('website-themes-1280x720.png') });
  await page.getByRole('button', { name: 'Tạo theme', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Tạo theme website' });
  await dialog.getByLabel(/^Mã theme/).fill('MAU_XANH');
  await dialog.getByLabel('Tên theme', { exact: true }).fill('Mẫu xanh mới');
  await dialog.getByLabel('Mô tả', { exact: true }).fill('Mẫu dùng cho dòng họ');
  await dialog.getByRole('combobox', { name: 'Bố cục', exact: true }).selectOption('GARDEN');
  await dialog.getByRole('combobox', { name: 'Phông chữ', exact: true }).selectOption('SERIF');
  await dialog.getByRole('textbox', { name: 'Màu chủ đạo', exact: true }).fill('#123456');
  await page.screenshot({ path: testInfo.outputPath('website-theme-editor-1280x720.png') });
  await dialog.getByRole('button', { name: 'Lưu theme' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Đã lưu theme');
  await page.getByRole('button', { name: 'Chỉnh sửa Mẫu xanh mới', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Chỉnh sửa theme' });
  await expect(dialog.getByLabel(/^Mã theme/)).toBeDisabled();
  await expect(dialog.getByRole('combobox', { name: 'Bố cục', exact: true })).toHaveValue('GARDEN');
  await dialog.getByRole('checkbox', { name: 'Cho phép dòng họ chọn theme này' }).uncheck();
  await dialog.getByRole('button', { name: 'Lưu theme' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: 'Mẫu xanh mới' })).toContainText('Đã tắt');
  await page.getByRole('button', { name: 'Chỉnh sửa Mặc định', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Cho phép dòng họ chọn theme này' }),
  ).toBeDisabled();
  expect(traffic.misses).toEqual([]);
});

test('theme conflict keeps the draft and requires an explicit reload before saving', async ({
  page,
}) => {
  let reads = 0;
  const { traffic } = await openConsole(page, {
    'GET /admin/website-themes': answer(200, paged([websiteThemes[1]!], 20)),
    'GET /admin/website-themes/2': (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, { ...websiteThemes[1]!, version: reads++ ? 4 : 3 }),
      }),
    'PATCH /admin/website-themes/2': answer(409, null, 'WEBSITE_VERSION_CONFLICT'),
  });
  await go(page, '/platform?tab=themes');
  await page.getByRole('button', { name: 'Chỉnh sửa Truyền thống', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Chỉnh sửa theme' });
  await dialog.getByLabel('Tên theme', { exact: true }).fill('Bản nháp cần giữ');
  await dialog.getByRole('button', { name: 'Lưu theme' }).click();
  await expect(dialog).toContainText('Theme vừa được người khác sửa');
  await expect(dialog.getByLabel('Tên theme', { exact: true })).toHaveValue('Bản nháp cần giữ');
  await expect(dialog.getByRole('button', { name: 'Lưu theme' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Bỏ bản nháp và tải bản mới' }).click();
  await expect(dialog.getByLabel('Tên theme', { exact: true })).toHaveValue('Truyền thống');
  await expect(dialog.getByRole('button', { name: 'Lưu theme' })).toBeEnabled();
  expect(reads).toBeGreaterThanOrEqual(2);
  expect(traffic.misses).toEqual([]);
});

test('theme listing distinguishes failure from empty and supports retry and pagination', async ({
  page,
}) => {
  let failing = true;
  await openConsole(page, {
    'GET /admin/website-themes': (route, call) => {
      if (failing) return route.fulfill({ status: 500, json: envelope(500, null) });
      const second = call.query.get('page') === '1';
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          ...paged(second ? [] : websiteThemes, 20),
          pageNumber: second ? 1 : 0,
          totalPages: 2,
          last: second,
        }),
      });
    },
  });
  await go(page, '/platform?tab=themes');
  await expect(page.getByText('Chưa có theme', { exact: true })).toHaveCount(0);
  failing = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Danh sách theme website' })).toBeVisible();
  await page.getByRole('button', { name: 'Sau', exact: true }).click();
  await expect(page.getByText('Chưa có theme', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sau', exact: true })).toBeDisabled();
});

test('an ordinary user cannot reach theme management by direct URL', async ({ page }) => {
  let themeReads = 0;
  const rec = recording('member');
  await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /admin/me': answer(403, null, 'ACCESS_DENIED'),
    'GET /admin/website-themes': (route) => {
      themeReads++;
      return route.fulfill({ status: 403, json: envelope(403, null) });
    },
  });
  await signIn(page, rec);
  await go(page, '/platform?tab=themes');
  await expect(
    page.getByText('Bạn chưa có quyền quản trị hệ thống', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo theme', exact: true })).toHaveCount(0);
  expect(themeReads).toBe(0);
});
const people = {
  1: {
    id: 1,
    email: 'fe-preview-owner@example.test',
    fullName: 'Lê Đình Quang',
    platformRole: 'PLATFORM_ADMIN',
  },
  2: {
    id: 2,
    email: 'fe-preview-member@example.test',
    fullName: 'Lê Thị Ngọc',
    platformRole: 'USER',
  },
} as const;
const account = (key: 1 | 2, status = 'ACTIVE') => ({
  ...people[key],
  status,
  emailVerified: true,
  createdAt: stamp,
  updatedAt: stamp,
  counts: { ownedClans: key === 1 ? 1 : 0, activeMemberships: 1, orders: 0 },
});

const omit = (body: unknown, ...keys: string[]) =>
  Object.fromEntries(
    Object.entries(body as Record<string, unknown>).filter(([key]) => !keys.includes(key)),
  );
const settingsTerms = {
  freeMaxTrees: 100,
  freeMaxMembers: 100000,
  newOrdersEnabled: true,
  renewalsEnabled: false,
  checkoutTtlMinutes: 15,
  retroRequestsEnabled: false,
};
const planTerms = {
  name: 'Gói 30 ngày',
  description: null,
  price: 12000,
  currency: 'VND',
  durationDays: 30,
  maxTrees: 200,
  maxMembers: 200000,
  maxRetroRestorations: 5,
  saleEnabled: true,
};
type Revision = {
  id: number;
  version: number;
  actorId: number;
  recordedAt: string;
  reasonCode: string;
  note: string | null;
  sourceRevisionId: number | null;
  terms: typeof settingsTerms;
};

function consoleAnswers() {
  const state = {
    member: 'ACTIVE',
    revisionReads: 0,
    settings: { version: 3, terms: settingsTerms },
    plan: { id: 1, code: 'SANDBOX_30D', version: 2, terms: planTerms, validationErrors: [] },
    revisions: [
      {
        id: 31,
        version: 3,
        actorId: 1,
        recordedAt: '2026-10-28T03:00:00Z',
        reasonCode: 'SERVICE_LAUNCH',
        note: 'Mở bán gói 30 ngày',
        sourceRevisionId: null,
        terms: settingsTerms,
      },
    ] as Revision[],
  };
  const handlers: Record<string, Handler> = {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /admin/me': answer(200, 1),
    'GET /admin/stats/overview': answer(200, {
      evaluatedAt: stamp,
      users: { total: 2, active: 2, inactive: 0, pending: 0, banned: 0, platformAdmins: 1 },
      content: { clans: 3, familyTrees: 4, members: 26, events: 5 },
      subscription: { total: 2, ordersByState: { PAID: 1, EXPIRED: 1 }, activePeriods: 1 },
      reports: { total: 1, byStatus: { OPEN: 1 } },
    }),
    'GET /admin/users': (route, call) => {
      const word = call.query.get('email') ?? '';
      const rows = [account(2, state.member), account(1)]
        .filter((row) => row.email.includes(word))
        .map((row) => ({ ...row, counts: null }));
      return route.fulfill({ status: 200, json: envelope(200, paged(rows, 20)) });
    },
    'GET /admin/users/1': answer(200, account(1)),
    'GET /admin/users/2': (route) =>
      route.fulfill({ status: 200, json: envelope(200, account(2, state.member)) }),
    'PATCH /admin/users/2/status': (route, call) => {
      state.member = (call.body as { status: string }).status;
      return route.fulfill({ status: 200, json: envelope(200, account(2, state.member)) });
    },
    'GET /admin/clans': answer(
      200,
      paged(
        [
          {
            id: 3,
            code: 'LEDINH',
            name: 'Dòng họ Lê Đình',
            ownerId: 1,
            activeMembers: 2,
            createdAt: stamp,
          },
        ],
        20,
      ),
    ),
    'GET /admin/clans/3': answer(200, {
      id: 3,
      code: 'LEDINH',
      name: 'Dòng họ Lê Đình',
      description: 'Dòng họ thử của bản ghi.',
      ownerId: 1,
      createdAt: stamp,
      memberCounts: { ACTIVE: 2, PENDING: 1 },
      treeCount: 1,
    }),
    'GET /admin/subscription-settings': (route) =>
      route.fulfill({ status: 200, json: envelope(200, state.settings) }),
    'POST /admin/subscription-settings/preview': (route, call) => {
      // Like the server: consent is needed only when a free limit goes down from the current one.
      const next = call.body as { version: number; freeMaxTrees: number; freeMaxMembers: number };
      if (next.version !== state.settings.version)
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'SUBSCRIPTION_VERSION_CONFLICT'),
        });
      const now = state.settings.terms;
      const lower =
        next.freeMaxTrees < now.freeMaxTrees || next.freeMaxMembers < now.freeMaxMembers;
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          version: state.settings.version,
          affectedClans: lower ? 2 : 0,
          acknowledgementRequired: lower,
          applicability: 'FREE_AND_FUTURE_COMMANDS',
        }),
      });
    },
    'PATCH /admin/subscription-settings': (route, call) => {
      const body = call.body as Record<string, unknown> & { version: number };
      if (body.version !== state.settings.version)
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'SUBSCRIPTION_VERSION_CONFLICT'),
        });
      const terms = omit(
        body,
        'version',
        'reasonCode',
        'acknowledgeReduction',
        'note',
        'sourceRevisionId',
      );
      state.revisions.unshift({
        id: 40 + state.revisions.length,
        version: state.settings.version + 1,
        actorId: 1,
        recordedAt: '2026-10-31T02:00:00Z',
        reasonCode: body.reasonCode as string,
        note: null,
        sourceRevisionId: (body.sourceRevisionId as number) ?? null,
        terms: terms as typeof state.settings.terms,
      });
      state.settings = {
        version: state.settings.version + 1,
        terms: terms as typeof state.settings.terms,
      };
      return route.fulfill({ status: 200, json: envelope(200, state.settings) });
    },
    'GET /admin/subscription-settings/revisions': async (route) => {
      // Later reads answer slowly, so a list kept from an earlier opening would show meanwhile.
      if (state.revisionReads++ > 0) await new Promise((done) => setTimeout(done, 600));
      return route.fulfill({ status: 200, json: envelope(200, paged(state.revisions, 20)) });
    },
    'POST /admin/subscription-plans': (route, call) => {
      const body = call.body as { code: string } & Record<string, unknown>;
      if (body.code === 'SANDBOX_30D')
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'SUBSCRIPTION_ORDER_STATE_CONFLICT'),
        });
      const { code } = body;
      const terms = omit(body, 'code', 'reasonCode', 'note');
      return route.fulfill({
        status: 201,
        json: envelope(201, { id: 9, code, version: 0, terms, validationErrors: [] }),
      });
    },
    'POST /admin/subscription-plans/1/preview': (route, call) => {
      if ((call.body as { version: number }).version !== state.plan.version)
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'SUBSCRIPTION_VERSION_CONFLICT'),
        });
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          version: state.plan.version,
          affectedClans: 0,
          acknowledgementRequired: false,
          applicability: 'FUTURE_ORDERS_ONLY',
        }),
      });
    },
    'GET /admin/subscription-plans/1/revisions': (route) => {
      const plan = state.plan.terms;
      const revision = (id: number, version: number, terms: typeof plan, reasonCode: string) => ({
        id,
        version,
        actorId: 1,
        recordedAt: '2026-10-25T03:00:00Z',
        reasonCode,
        note: null,
        sourceRevisionId: null,
        terms,
      });
      return route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged(
            [
              revision(12, state.plan.version, plan, 'PRICING_UPDATE'),
              revision(11, 1, { ...plan, price: 10000 }, 'SERVICE_LAUNCH'),
            ],
            20,
          ),
        ),
      });
    },
    'PATCH /admin/subscription-plans/1': (route, call) => {
      if ((call.body as { version: number }).version !== state.plan.version)
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'SUBSCRIPTION_VERSION_CONFLICT'),
        });
      const terms = omit(
        call.body,
        'version',
        'reasonCode',
        'note',
        'sourceRevisionId',
      ) as typeof planTerms;
      state.plan = { ...state.plan, version: state.plan.version + 1, terms };
      return route.fulfill({
        status: 200,
        json: envelope(200, state.plan),
      });
    },
    'GET /admin/clans/3/subscription': answer(200, {
      clanId: 3,
      planCode: 'SANDBOX_30D',
      startsAt: '2026-10-20T00:00:00Z',
      endsAt: '2026-11-19T00:00:00Z',
      maxTrees: 200,
      maxMembers: 200000,
      maxRetroRestorations: 5,
      usageTrees: 1,
      usageMembers: 15,
      activeAndFuturePeriods: [
        { periodId: 4, startsAt: '2026-10-20T00:00:00Z', endsAt: '2026-11-19T00:00:00Z' },
      ],
    }),
    'GET /admin/clans/3/retro-usage': answer(200, {
      periodId: 4,
      limit: 5,
      consumed: 1,
      reserved: 0,
      remaining: 4,
      startsAt: '2026-10-20T00:00:00Z',
      endsAt: '2026-11-19T00:00:00Z',
    }),
    'GET /admin/restoration-requests': answer(
      200,
      paged(
        [
          {
            requestId: 31,
            clanId: 3,
            periodId: 4,
            version: 3,
            status: 'DONE',
            quotaState: 'CONSUMED',
            mode: 'RESTORE',
            queuedAt: '2026-10-21T03:00:00Z',
            completedAt: '2026-10-21T03:02:00Z',
            errorCode: null,
            hasResult: true,
            aiAssisted: true,
          },
        ],
        20,
      ),
    ),
    'GET /admin/subscription-plans': (route) =>
      route.fulfill({ status: 200, json: envelope(200, paged([state.plan], 20)) }),
    'GET /admin/subscription-orders': answer(
      200,
      paged(
        [
          {
            id: 7,
            orderCode: 'S1a2b3c',
            clanId: 3,
            buyerId: 1,
            planCodeSnapshot: 'SANDBOX_30D',
            amount: 12000,
            currency: 'VND',
            storedState: 'PAID',
            effectiveState: 'PAID',
            version: 2,
            paymentExpiresAt: '2026-10-30T02:30:00Z',
            createdAt: stamp,
          },
        ],
        20,
      ),
    ),
    'GET /admin/subscription-payment-events': answer(
      200,
      paged(
        [
          {
            id: 9,
            orderId: 7,
            result: 'APPLIED',
            amount: 12000,
            responseCode: '00',
            transactionStatus: '00',
            reviewReason: null,
            createdAt: stamp,
          },
        ],
        20,
      ),
    ),
    'GET /admin/audit-logs': answer(
      200,
      paged(
        [
          {
            id: 31,
            actorId: 1,
            action: 'ADMIN_USER_STATUS_UPDATE',
            entityType: 'USER',
            entityId: 2,
            details: '{"from":"ACTIVE","to":"BANNED","reason":"POLICY_VIOLATION"}',
            createdAt: stamp,
          },
        ],
        20,
      ),
    ),
  };
  return { state, handlers };
}

async function openConsole(page: Page, extra: Record<string, Handler> = {}) {
  const rec = recording('owner');
  const errors = watchConsole(page);
  const { state, handlers } = consoleAnswers();
  const traffic = await serve(page, rec, { ...handlers, ...extra });
  await signIn(page, rec);
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Hệ thống', exact: true })
    .click();
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Quản trị hệ thống', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Quản trị hệ thống', exact: true })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Điều hướng quản trị hệ thống' }),
  ).toBeVisible();
  await expect(page.locator('aside.desktop-sidebar')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Cây gia phả', exact: true })).toHaveCount(0);
  return { state, traffic, errors };
}

/** A console section, found by its heading rather than by its place on the tab. */
const block = (page: Page, heading: string) =>
  page
    .locator('.api-platform-block')
    .filter({ has: page.getByRole('heading', { name: heading, exact: true }) });

test('a confirmed administrator reads the figures and locks an account with a recorded reason', async ({
  page,
}, testInfo) => {
  const { traffic, errors } = await openConsole(page);
  await page.screenshot({ path: testInfo.outputPath('platform-overview-1280x720.png') });
  const cards = page.locator('.api-platform-card');
  await expect(cards.filter({ hasText: 'Tài khoản' })).toContainText('Quản trị hệ thống1');
  await expect(cards.filter({ hasText: 'Gói dịch vụ' })).toContainText('Đã thanh toán1');
  await expect(cards.filter({ hasText: 'Phản ánh' })).toContainText('Đang mở1');
  await expectPlainWords(page, 'overview');

  const navigation = page.getByRole('navigation', { name: 'Điều hướng quản trị hệ thống' });
  await navigation.getByRole('link', { name: 'Tài khoản', exact: true }).click();
  await expect(navigation.getByRole('link', { name: 'Tài khoản', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('tab', { name: 'Tài khoản', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('searchbox', { name: 'Tìm theo email' }).fill('member');
  await expect(page.locator('.api-platform-table tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Xem Lê Thị Ngọc', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Lê Thị Ngọc' });
  await expect(dialog.getByRole('button', { name: 'Khóa tài khoản' })).toBeDisabled();
  await dialog.getByLabel('Lý do ghi vào nhật ký').selectOption('POLICY_VIOLATION');
  await dialog.getByRole('button', { name: 'Khóa tài khoản' }).click();
  const confirm = page.getByRole('dialog', { name: 'Khóa tài khoản này?' });
  await expect(confirm).toContainText('Vi phạm quy định sử dụng');
  await confirm.getByRole('button', { name: 'Khóa tài khoản' }).click();
  await expect(dialog.getByRole('status')).toContainText('Đã chuyển tài khoản sang “Đã khóa”.');
  await expect(dialog.locator('.api-platform-facts')).toContainText('Đã khóa');
  await expect(dialog.getByRole('button', { name: 'Mở lại tài khoản' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('account-locked.png') });
  const write = traffic.writes.at(-1)!;
  expect([write.method, write.path, write.body]).toEqual([
    'PATCH',
    '/admin/users/2/status',
    { status: 'BANNED', reasonCode: 'POLICY_VIOLATION' },
  ]);
  expect(write.headers['content-type']).toContain('application/json');
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(page.locator('.api-platform-badge').first()).toHaveText('Đã khóa');

  // The administrator's own account offers no status change.
  await page.getByRole('searchbox', { name: 'Tìm theo email' }).fill('owner');
  await expect(page.locator('.api-platform-table tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Xem Lê Đình Quang', exact: true }).click();
  const self = page.getByRole('dialog', { name: 'Lê Đình Quang' });
  await expect(self).toContainText('Bạn không tự đổi trạng thái tài khoản của mình.');
  await expect(self.getByRole('button', { name: 'Khóa tài khoản' })).toHaveCount(0);
  await self.getByRole('button', { name: 'Đóng' }).click();
  expect(traffic.writes).toHaveLength(1);
  expect(traffic.unauthorized).toEqual([]);
  expect(errors).toEqual([]);
});

test('clans show their plan, the catalogue and the log are worded plainly', async ({ page }) => {
  const { traffic, errors } = await openConsole(page);
  await page.getByRole('tab', { name: 'Dòng họ', exact: true }).click();
  await page.getByRole('button', { name: 'Xem Dòng họ Lê Đình', exact: true }).click();
  const clan = page.getByRole('dialog', { name: 'Dòng họ Lê Đình' });
  await expect(clan).toContainText('Mã dòng họLEDINH');
  await expect(clan).toContainText('Chờ duyệt1');
  await expect(clan).toContainText('Gói đang dùngGói 30 ngày');
  await expect(clan).toContainText('Hồ sơ thành viên15 / 200000');
  await expect(clan).toContainText('Lượt phục hồi ảnhCòn 4 / 5');
  await expect(clan).toContainText('Trang quản trị không mở cây gia phả hay hồ sơ của dòng họ.');
  await expectPlainWords(page, 'clan');
  await clan.getByRole('button', { name: 'Đóng' }).click();

  await page.getByRole('tab', { name: 'Gói dịch vụ' }).click();
  await expect(page.locator('.api-platform-block').first()).toContainText(
    'Gia hạn cùng góiĐang tắt',
  );
  await expect(page.getByRole('button', { name: 'Sửa cấu hình' })).toBeVisible();
  await expect(
    page.getByText('Đang hoàn thiện: sửa gói và cấu hình ngay trên trang này.'),
  ).toHaveCount(0);
  await expect(page.locator('.api-platform-block').nth(1)).toContainText(
    '200 cây · 200000 hồ sơ · 5 lượt phục hồi ảnh',
  );
  // Orders and payment results have their own tab, and so do AI photo restorations (167f257).
  await page.getByRole('tab', { name: 'Thanh toán' }).click();
  await expect(block(page, 'Kết quả thanh toán')).toContainText('Đã ghi nhận');
  await page.getByRole('tab', { name: 'Phục hồi ảnh AI' }).click();
  await expect(block(page, 'Yêu cầu phục hồi ảnh AI')).toContainText(
    '#31Dòng họ số 3Phục hồiĐã xongĐã dùng 1 lượt',
  );

  await page.getByRole('tab', { name: 'Nhật ký' }).click();
  await expect(page.locator('.api-platform-table tbody tr')).toContainText([
    'Đổi trạng thái tài khoản',
  ]);
  await page.getByLabel('Từ ngày: ngày', { exact: true }).fill('01');
  await page.getByLabel('Từ ngày: tháng', { exact: true }).fill('10');
  await page.getByLabel('Từ ngày: năm', { exact: true }).fill('2026');
  await expect
    .poll(() =>
      traffic.calls
        .find((call) => call.path === '/admin/audit-logs' && call.query.get('from'))
        ?.query.get('from'),
    )
    .toBe('2026-10-01T00:00:00');
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('server failures in a section stay in that section with a retry', async ({ page }) => {
  const broken = answer(500, null);
  const { errors } = await openConsole(page, {
    'GET /admin/stats/overview': broken,
    'GET /admin/users': broken,
    'GET /admin/subscription-orders': broken,
  });
  await expect(page.getByRole('alert')).toContainText('Chưa tải được tổng quan hệ thống');
  await expect(page.getByRole('alert').getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await page.getByRole('tab', { name: 'Tài khoản' }).click();
  await expect(page.getByRole('alert')).toContainText('Chưa tải được danh sách tài khoản');
  await page.getByRole('tab', { name: 'Gói dịch vụ' }).click();
  // The terms and plans still show when only the order list fails.
  await expect(page.locator('.api-platform-block').first()).toContainText('Nhận đơn mớiĐang bật');
  // The order list has its own tab now (167f257): its failure stays in its block, with a retry,
  // and the payment results beside it still show.
  await page.getByRole('tab', { name: 'Thanh toán' }).click();
  const orders = block(page, 'Đơn mua gói');
  await expect(orders.getByRole('alert')).toContainText('Chưa tải được danh sách đơn');
  await expect(orders.getByRole('alert').getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await expect(block(page, 'Kết quả thanh toán')).toContainText('Đã ghi nhận');
  expect(errors).toEqual([]);
});

test('an account the server does not confirm sees no console', async ({ page }) => {
  const rec = recording('member');
  const errors = watchConsole(page);
  const traffic = await serve(page, rec, { 'GET /me/subscription-orders': answer(200, paged([])) });
  await signIn(page, rec);
  await expect(
    page
      .locator('aside.desktop-sidebar')
      .getByRole('link', { name: 'Quản trị hệ thống', includeHidden: true }),
  ).toHaveCount(0);
  await go(page, '/platform');
  await expect(page.getByText('Bạn chưa có quyền quản trị hệ thống')).toBeVisible();
  // Only the probe (it may run twice under the dev server's double mount); nothing else is asked.
  expect(
    new Set(
      traffic.calls.filter((call) => call.path.startsWith('/admin/')).map((call) => call.path),
    ),
  ).toEqual(new Set(['/admin/me']));
  expect(errors).toEqual([]);
});

test('a settings change is previewed, a lower free limit needs consent, and the history puts it back', async ({
  page,
}, testInfo) => {
  const { traffic, errors } = await openConsole(page);
  await page.getByRole('tab', { name: 'Gói dịch vụ' }).click();
  await page.getByRole('button', { name: 'Sửa cấu hình' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sửa cấu hình gói dịch vụ' });
  await dialog.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Chưa có thay đổi nào.');
  await dialog.getByLabel('Số cây tối đa').fill('20');
  await dialog.getByRole('checkbox', { name: 'Nhận yêu cầu phục hồi ảnh AI' }).check();
  await dialog.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Hãy chọn lý do thay đổi.');
  await dialog.getByLabel('Lý do thay đổi').selectOption('POLICY_UPDATE');
  await dialog.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  const review = dialog.locator('.api-platform-review');
  await expect(review).toContainText('Gói miễn phí: số cây tối đa100 → 20');
  await expect(review).toContainText('Nhận yêu cầu phục hồi ảnh AITắt → Bật');
  await expect(review).toContainText('2 dòng họ đang dùng gói miễn phí vượt hạn mức mới');
  const save = dialog.getByRole('button', { name: 'Lưu cấu hình' });
  await expect(save).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Tôi hiểu và vẫn giảm hạn mức.' }).check();
  await page.screenshot({ path: testInfo.outputPath('settings-review.png') });
  await save.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu cấu hình gói dịch vụ.' }),
  ).toBeVisible();
  await expect(page.locator('.api-platform-block').first()).toContainText('Gói miễn phí: số cây20');
  const terms = { ...settingsTerms, freeMaxTrees: 20, retroRequestsEnabled: true };
  expect(traffic.writes.map((call) => [call.method, call.path, call.body])).toEqual([
    [
      'POST',
      '/admin/subscription-settings/preview',
      { version: 3, ...terms, reasonCode: 'POLICY_UPDATE' },
    ],
    [
      'PATCH',
      '/admin/subscription-settings',
      { version: 3, ...terms, acknowledgeReduction: true, reasonCode: 'POLICY_UPDATE' },
    ],
  ]);

  await page.getByRole('button', { name: 'Lịch sử thay đổi' }).click();
  const history = page.getByRole('dialog', { name: 'Cấu hình gói dịch vụ' });
  const rows = history.locator('.api-platform-history li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Đang dùng');
  await expect(rows.nth(1)).toContainText('Lý do: Mở dịch vụ mới · Mở bán gói 30 ngày');
  // Putting an old revision back is reviewed first, like any change.
  await rows.nth(1).getByRole('button', { name: 'Đưa về lần sửa này' }).click();
  const back = history.locator('.api-platform-review');
  await expect(back).toContainText('Gói miễn phí: số cây tối đa20 → 100');
  await expect(back).toContainText('Nhận yêu cầu phục hồi ảnh AIBật → Tắt');
  await expect(
    history.getByRole('checkbox', { name: 'Tôi hiểu và vẫn giảm hạn mức.' }),
  ).toHaveCount(0);
  expect(traffic.writes.at(-1)!.path).toBe('/admin/subscription-settings/preview');
  await history.getByRole('button', { name: 'Xác nhận đưa về' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã đưa cấu hình về lần sửa đã chọn.' }),
  ).toBeVisible();
  const restore = traffic.writes.at(-1)!;
  expect([restore.method, restore.body]).toEqual([
    'PATCH',
    { version: 4, ...settingsTerms, reasonCode: 'ROLLBACK', sourceRevisionId: 31 },
  ]);
  await expect(page.locator('.api-platform-block').first()).toContainText(
    'Gói miễn phí: số cây100',
  );

  // Going back to the lower limit asks for the same consent as the editor.
  await page.getByRole('button', { name: 'Lịch sử thay đổi' }).click();
  await expect(history).toBeVisible();
  expect(await rows.count()).toBe(0);
  await expect(rows).toHaveCount(3);
  await rows.nth(1).getByRole('button', { name: 'Đưa về lần sửa này' }).click();
  await expect(back).toContainText('2 dòng họ đang dùng gói miễn phí vượt hạn mức mới');
  const confirmBack = history.getByRole('button', { name: 'Xác nhận đưa về' });
  await expect(confirmBack).toBeDisabled();
  await history.getByRole('checkbox', { name: 'Tôi hiểu và vẫn giảm hạn mức.' }).check();
  await confirmBack.click();
  await expect(page.locator('.api-platform-block').first()).toContainText('Gói miễn phí: số cây20');
  const lowered = traffic.writes.at(-1)!;
  expect([lowered.method, lowered.body]).toEqual([
    'PATCH',
    {
      version: 5,
      ...terms,
      acknowledgeReduction: true,
      reasonCode: 'ROLLBACK',
      sourceRevisionId: 41,
    },
  ]);
  expect(await page.locator('main').innerText()).not.toMatch(technicalWords);
  expect(errors).toEqual([]);
});

test('a plan is created with a checked code and changed through a preview', async ({ page }) => {
  const { traffic, errors } = await openConsole(page);
  await page.getByRole('tab', { name: 'Gói dịch vụ' }).click();
  await page.getByRole('button', { name: 'Tạo gói' }).click();
  const create = page.getByRole('dialog', { name: 'Tạo gói mới' });
  await create.getByLabel('Mã gói').fill('goi nam');
  await create.getByLabel('Tên gói').fill('Gói gia đình 1 năm');
  await create.getByLabel('Giá (đồng)').fill('300000');
  await create.getByLabel('Thời hạn (ngày)').fill('365');
  await create.getByLabel('Số cây tối đa').fill('5');
  await create.getByLabel('Số hồ sơ tối đa').fill('2000');
  // Exact: the "gói mua thêm lượt phục hồi ảnh AI" checkbox carries these words too.
  await create.getByLabel('Lượt phục hồi ảnh AI', { exact: true }).fill('20');
  await create.getByRole('checkbox', { name: /Đang bán/ }).check();
  await create.getByLabel('Lý do thay đổi').selectOption('SERVICE_LAUNCH');
  await create.getByRole('button', { name: 'Tạo gói' }).click();
  await expect(create.getByRole('alert')).toContainText('Mã gói gồm chữ in hoa');
  await create.getByLabel('Mã gói').fill('SANDBOX_30D');
  await create.getByRole('button', { name: 'Tạo gói' }).click();
  await expect(create.locator('.workspace-problem')).toContainText(
    'Mã gói này đã có. Hãy chọn mã khác.',
  );
  await create.getByLabel('Mã gói').fill('GIA_DINH_NAM');
  await create.getByRole('button', { name: 'Tạo gói' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã tạo gói “Gói gia đình 1 năm”.' }),
  ).toBeVisible();
  expect(traffic.writes.at(-1)!.body).toEqual({
    code: 'GIA_DINH_NAM',
    name: 'Gói gia đình 1 năm',
    description: null,
    price: 300000,
    currency: 'VND',
    durationDays: 365,
    maxTrees: 5,
    maxMembers: 2000,
    maxRetroRestorations: 20,
    saleEnabled: true,
    reasonCode: 'SERVICE_LAUNCH',
  });

  await page.getByRole('button', { name: 'Sửa gói Gói 30 ngày' }).click();
  const edit = page.getByRole('dialog', { name: 'Sửa gói Gói 30 ngày' });
  await expect(edit).toContainText('Mã gói SANDBOX_30D không đổi được.');
  await edit.getByLabel('Giá (đồng)').fill('3000');
  await edit.getByLabel('Lý do thay đổi').selectOption('PRICING_UPDATE');
  await edit.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  await expect(edit.getByRole('alert')).toHaveText('Gói đang bán cần giá từ 5 000 đ.');
  await edit.getByLabel('Giá (đồng)').fill('15000');
  await edit.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  const review = edit.locator('.api-platform-review');
  await expect(review).toContainText('Giá12.000 đ → 15.000 đ');
  await expect(review).toContainText('Chỉ áp dụng cho đơn mua mới');
  await edit.getByRole('button', { name: 'Lưu gói' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã lưu gói “Gói 30 ngày”.' }),
  ).toBeVisible();
  const saved = traffic.writes.at(-1)!;
  expect([saved.method, saved.path]).toEqual(['PATCH', '/admin/subscription-plans/1']);
  expect(saved.body).toMatchObject({
    version: 2,
    price: 15000,
    saleEnabled: true,
    reasonCode: 'PRICING_UPDATE',
  });
  await expect(page.getByRole('table', { name: 'Các gói', exact: true })).toContainText('15.000 đ');

  // An older price comes back through the same review.
  await page.getByRole('button', { name: 'Lịch sử gói Gói 30 ngày' }).click();
  const history = page.getByRole('dialog', { name: 'Gói Gói 30 ngày' });
  const rows = history.locator('.api-platform-history li');
  await expect(rows).toHaveCount(2);
  await rows.nth(1).getByRole('button', { name: 'Đưa về lần sửa này' }).click();
  await expect(history.locator('.api-platform-review')).toContainText('Giá15.000 đ → 10.000 đ');
  await history.getByRole('button', { name: 'Xác nhận đưa về' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã đưa gói về lần sửa đã chọn.' }),
  ).toBeVisible();
  expect(traffic.writes.slice(-2).map((call) => [call.method, call.path])).toEqual([
    ['POST', '/admin/subscription-plans/1/preview'],
    ['PATCH', '/admin/subscription-plans/1'],
  ]);
  expect(traffic.writes.at(-1)!.body).toMatchObject({
    version: 3,
    price: 10000,
    reasonCode: 'ROLLBACK',
    sourceRevisionId: 11,
  });
  expect(await page.locator('main').innerText()).not.toMatch(technicalWords);
  expect(errors).toEqual([]);
});

for (const history of [false, true]) {
  test(`a reconnect keeps the settings ${history ? 'rollback' : 'draft'} on the reviewed version`, async ({
    page,
  }) => {
    const { state, traffic, errors } = await openConsole(page);
    state.revisions.push({
      ...state.revisions[0]!,
      id: 30,
      version: 2,
      terms: { ...settingsTerms, freeMaxTrees: 50 },
    });
    await page.getByRole('tab', { name: 'Gói dịch vụ' }).click();
    await page
      .getByRole('button', { name: history ? 'Lịch sử thay đổi' : 'Sửa cấu hình', exact: true })
      .click();
    const dialog = page.getByRole('dialog', {
      name: history ? 'Cấu hình gói dịch vụ' : 'Sửa cấu hình gói dịch vụ',
      exact: true,
    });
    if (history) {
      await dialog.getByRole('button', { name: 'Đưa về lần sửa này' }).click();
      await dialog.getByRole('checkbox', { name: 'Tôi hiểu và vẫn giảm hạn mức.' }).check();
    } else {
      await dialog.getByRole('checkbox', { name: 'Nhận yêu cầu phục hồi ảnh AI' }).check();
      await dialog.getByLabel('Lý do thay đổi').selectOption('POLICY_UPDATE');
      await dialog.getByRole('button', { name: 'Xem trước thay đổi' }).click();
    }
    await expect(dialog.locator('.api-platform-review')).toBeVisible();
    state.settings = { version: 4, terms: { ...settingsTerms, newOrdersEnabled: false } };
    const reads = traffic.calls.filter(
      (call) => call.method === 'GET' && call.path === '/admin/subscription-settings',
    ).length;
    // Reconnect naturally refetches stale queries while the dialog remains mounted.
    const now = await page.evaluate(() => Date.now());
    await page.clock.setFixedTime(new Date(now + 60_000));
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect
      .poll(
        () =>
          traffic.calls.filter(
            (call) => call.method === 'GET' && call.path === '/admin/subscription-settings',
          ).length,
      )
      .toBeGreaterThan(reads);
    await expect(page.locator('.api-platform-block').first()).toContainText('Nhận đơn mớiĐang tắt');
    await expect(dialog.locator('.api-platform-review')).not.toContainText('Nhận đơn mua gói mới');
    await dialog
      .getByRole('button', { name: history ? 'Xác nhận đưa về' : 'Lưu cấu hình', exact: true })
      .click();
    await expect(dialog.locator('.workspace-problem')).toContainText(
      'Mục này vừa được người khác sửa',
    );
    expect(traffic.writes.at(-1)!.body).toMatchObject({ version: 3, newOrdersEnabled: true });
    expect(state.settings).toEqual({
      version: 4,
      terms: { ...settingsTerms, newOrdersEnabled: false },
    });
    expect(errors).toEqual([]);
  });
}

for (const target of ['settings', 'plan'] as const) {
  for (const history of [false, true]) {
    test(`a conflicting ${target} ${history ? 'history' : 'editor'} reopens from a fresh read`, async ({
      page,
    }) => {
      const { state, traffic, errors } = await openConsole(page);
      const settings = target === 'settings';
      state.revisions.push({
        ...state.revisions[0]!,
        id: 30,
        version: 2,
        terms: { ...settingsTerms, freeMaxTrees: 50 },
      });
      await page.getByRole('tab', { name: 'Gói dịch vụ' }).click();
      const opener = page.getByRole('button', {
        name: settings
          ? history
            ? 'Lịch sử thay đổi'
            : 'Sửa cấu hình'
          : history
            ? 'Lịch sử gói Gói 30 ngày'
            : 'Sửa gói Gói 30 ngày',
        exact: true,
      });
      await opener.click();
      const dialog = page.getByRole('dialog', {
        name: settings
          ? history
            ? 'Cấu hình gói dịch vụ'
            : 'Sửa cấu hình gói dịch vụ'
          : history
            ? 'Gói Gói 30 ngày'
            : 'Sửa gói Gói 30 ngày',
        exact: true,
      });
      if (settings) state.settings = { version: 4, terms: { ...settingsTerms, freeMaxTrees: 120 } };
      else state.plan = { ...state.plan, version: 3, terms: { ...planTerms, price: 18000 } };
      const previewPath = settings
        ? '/admin/subscription-settings/preview'
        : '/admin/subscription-plans/1/preview';
      const review = async () => {
        if (history) {
          await dialog.getByRole('button', { name: 'Đưa về lần sửa này' }).click();
        } else {
          await dialog
            .getByLabel(settings ? 'Số cây tối đa' : 'Giá (đồng)')
            .fill(settings ? '20' : '15000');
          await dialog.getByLabel('Lý do thay đổi').selectOption('POLICY_UPDATE');
          await dialog.getByRole('button', { name: 'Xem trước thay đổi' }).click();
        }
      };
      await review();
      await expect(dialog.locator('.workspace-problem')).toContainText(
        'Mục này vừa được người khác sửa',
      );
      expect(traffic.writes.at(-1)!.path).toBe(previewPath);
      await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
      await expect(dialog).not.toBeVisible();
      await opener.click();
      await review();
      await expect(dialog.locator('.api-platform-review')).toContainText(
        settings ? '120 →' : '18.000 đ →',
      );
      expect(traffic.writes.at(-1)!.body).toMatchObject({ version: settings ? 4 : 3 });
      expect(traffic.writes.some((call) => call.method === 'PATCH')).toBe(false);
      expect(errors).toEqual([]);
    });
  }
}

test('invalid catalogue rows stay readable without hiding valid plans or inventing editable terms', async ({
  page,
}) => {
  const { traffic, errors } = await openConsole(page, {
    'GET /admin/subscription-plans': answer(
      200,
      paged(
        [
          { id: 1, code: 'SANDBOX_30D', version: 2, terms: planTerms, validationErrors: [] },
          {
            id: 2,
            code: 'LEGACY_NULL',
            version: 4,
            terms: null,
            validationErrors: ['INVALID_PLAN_TERMS'],
          },
          { id: 3, code: 'LEGACY_OMITTED', version: 1, validationErrors: ['INVALID_PLAN_TERMS'] },
        ],
        20,
      ),
    ),
    'GET /admin/subscription-plans/2/revisions': answer(
      200,
      paged(
        [
          {
            id: 45,
            version: 3,
            actorId: 1,
            recordedAt: stamp,
            reasonCode: 'POLICY_UPDATE',
            terms: planTerms,
          },
        ],
        20,
      ),
    ),
  });
  await page.getByRole('tab', { name: 'Gói dịch vụ' }).click();
  const table = page.getByRole('table', { name: 'Các gói', exact: true });
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(table).toContainText('Gói 30 ngày');
  for (const code of ['LEGACY_NULL', 'LEGACY_OMITTED']) {
    const row = table.getByRole('row').filter({ hasText: `Mã ${code}` });
    await expect(row).toContainText('Điều khoản gói chưa hợp lệ');
    await expect(row.getByRole('cell', { name: 'Chưa đọc được', exact: true })).toHaveCount(4);
    await expect(row.getByRole('button', { name: /^Sửa gói/ })).toHaveCount(0);
  }
  await table.getByRole('button', { name: 'Lịch sử gói LEGACY_NULL', exact: true }).click();
  const history = page.getByRole('dialog', { name: 'Gói LEGACY_NULL', exact: true });
  await expect(history).toContainText('Điều khoản hiện tại của gói chưa hợp lệ');
  await expect(history.locator('.api-platform-history li')).toHaveCount(1);
  await expect(history).toContainText('Giá: 12.000 đ');
  await expect(history.getByRole('button', { name: 'Đưa về lần sửa này' })).toHaveCount(0);
  await expect(history.getByText('Đang dùng', { exact: true })).toHaveCount(0);
  expect(traffic.writes).toHaveLength(0);
  await history.getByRole('button', { name: 'Đóng', exact: true }).click();
  await table.getByRole('button', { name: 'Sửa gói Gói 30 ngày', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Sửa gói Gói 30 ngày', exact: true });
  await editor.getByLabel('Giá (đồng)').fill('15000');
  await editor.getByLabel('Lý do thay đổi').selectOption('PRICING_UPDATE');
  await editor.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  await expect(editor.locator('.api-platform-review')).toContainText('Giá12.000 đ → 15.000 đ');
  expect(traffic.writes.map((call) => [call.method, call.path])).toEqual([
    ['POST', '/admin/subscription-plans/1/preview'],
  ]);
  expect(await page.locator('main').innerText()).not.toMatch(technicalWords);
  expect(errors).toEqual([]);
});
