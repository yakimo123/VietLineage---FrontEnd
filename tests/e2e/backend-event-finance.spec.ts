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
  type Recording,
} from '../support/stitch-replay';

/**
 * Tab “Kế hoạch & dự toán” on an event (part 1 of event finance, BE 858aeb0). Reads of the
 * fictional demo clan are replayed; the plan is answered by a small stand-in that keeps the
 * documented rules (versions, Idempotency-Key replay, allowed fields). Intercepted contracts
 * only, not live backend evidence (see backend-event-finance-live.spec.ts).
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires isolated API mode, intercepted contracts not live backend evidence.',
);

const owner = recording('owner');
const member = recording('member');
const coordinator = { userId: 700, fullName: 'Nguyễn Văn Phụ Trách' };
const keyPattern = /^[A-Za-z0-9._:-]{1,128}$/;

type Row = {
  name: string;
  description?: string;
  quantity: number;
  unitCost: number;
  assigneeId?: number;
};
type Item = Required<Omit<Row, 'description' | 'assigneeId'>> & {
  id: number;
  version: number;
  position: number;
  description: string | null;
  plannedAmount: number;
  assigneeId: number | null;
  assigneeName: string | null;
  workState: 'TODO' | 'IN_PROGRESS' | 'DONE';
};
type Plan = {
  id: number;
  clanId: number;
  eventId: number;
  version: number;
  name: string;
  purpose: string;
  environment: 'SANDBOX' | 'LIVE';
  state: 'DRAFT' | 'APPROVED' | 'FUNDRAISING' | 'CLOSED' | 'SETTLED';
  budgetRevision: number;
  budgetTotal: number;
  createdById: number;
  approvedById: number | null;
  approvedAt: string | null;
  items: Item[];
};
type Sent = { method: string; path: string; key: string; raw: string; body: unknown; type: string };
type Reply = { status: number; data?: unknown; errorCode?: string };

const planFields = ['name', 'purpose', 'environment', 'items'];
const rowFields = ['name', 'description', 'quantity', 'unitCost', 'assigneeId'];
const only = (value: unknown, allowed: string[]) =>
  value !== null &&
  typeof value === 'object' &&
  Object.keys(value).every((key) => allowed.includes(key));

/**
 * The finance plan of one event as BE 858aeb0 keeps it: one plan per event, PUT replaces every
 * item (new ids), each write bumps the plan version, progress carries the item's own version,
 * and a known key with the same body replays its first answer instead of writing again.
 */
function planServer(rec: Recording, eventId: number, initial: Plan | null = null) {
  const state = { plan: initial, reads: 0, failReads: false };
  const sent: Sent[] = [];
  const seen = new Map<string, { op: string; raw: string; reply: Reply }>();
  const base = `/clans/3/events/${eventId}/finance`;
  const names = new Map([
    [coordinator.userId, coordinator.fullName],
    [rec.meta.user.id, rec.meta.user.fullName],
  ]);
  let nextId = 601;
  const toItems = (rows: Row[]): Item[] =>
    rows.map((row, position) => ({
      id: nextId++,
      version: 0,
      position,
      name: row.name,
      description: row.description ?? null,
      quantity: row.quantity,
      unitCost: row.unitCost,
      plannedAmount: row.quantity * row.unitCost,
      assigneeId: row.assigneeId ?? null,
      assigneeName: row.assigneeId ? (names.get(row.assigneeId) ?? null) : null,
      workState: 'TODO',
    }));
  const total = (items: Item[]) => items.reduce((sum, item) => sum + item.plannedAmount, 0);
  const ack = (type: string, id: number, version: number, result: string): Reply => ({
    status: 200,
    data: { resourceType: type, resourceId: id, resultVersion: version, state: result },
  });
  const refuse = (status: number, errorCode: string): Reply => ({ status, errorCode });
  async function command(
    route: Route,
    call: Call,
    op: string,
    allowed: (body: unknown) => boolean,
    apply: (body: Record<string, unknown>) => Reply,
    lose = false,
  ) {
    const raw = route.request().postData() ?? '';
    const key = call.headers['idempotency-key'] ?? '';
    sent.push({
      method: call.method,
      path: call.path,
      key,
      raw,
      body: call.body,
      type: call.headers['content-type'] ?? '',
    });
    let reply: Reply;
    const previous = seen.get(key);
    if (!keyPattern.test(key) || !allowed(call.body))
      reply = refuse(400, 'INVALID_EVENT_FINANCE_REQUEST');
    else if (previous)
      reply =
        previous.op === op && previous.raw === raw
          ? previous.reply
          : refuse(409, 'EVENT_FINANCE_COMMAND_CONFLICT');
    else {
      reply = apply(call.body as Record<string, unknown>);
      if (reply.status < 400) seen.set(key, { op, raw, reply });
    }
    // The server did the work, but its answer never reached the browser.
    if (lose) return route.abort('failed');
    await route.fulfill({
      status: reply.status,
      json: envelope(reply.status, reply.data ?? null, reply.errorCode),
    });
  }
  const loseNext = new Set<string>();
  const handlers: Record<string, Handler> = {
    [`GET ${base}/plan`]: (route) => {
      state.reads += 1;
      if (state.failReads) return route.fulfill({ status: 500, json: envelope(500, null) });
      return state.plan
        ? route.fulfill({ json: envelope(200, state.plan) })
        : route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
    },
    [`POST ${base}/plan`]: (route, call) =>
      command(
        route,
        call,
        'create',
        (body) =>
          only(body, planFields) &&
          ((body as { items: unknown[] }).items ?? []).every((row) => only(row, rowFields)),
        (body) => {
          if (state.plan) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          const items = toItems(body.items as Row[]);
          state.plan = {
            id: 501,
            clanId: 3,
            eventId,
            version: 0,
            name: body.name as string,
            purpose: body.purpose as string,
            environment: body.environment as Plan['environment'],
            state: 'DRAFT',
            budgetRevision: 1,
            budgetTotal: total(items),
            createdById: rec.meta.user.id,
            approvedById: null,
            approvedAt: null,
            items,
          };
          return { ...ack('PLAN', 501, 0, 'DRAFT'), status: 201 };
        },
        loseNext.delete('create'),
      ),
    [`PUT ${base}/plan`]: (route, call) =>
      command(
        route,
        call,
        'update',
        (body) =>
          only(body, ['expectedVersion', ...planFields]) &&
          ((body as { items: unknown[] }).items ?? []).every((row) => only(row, rowFields)),
        (body) => {
          const plan = state.plan;
          if (!plan) return refuse(404, 'RESOURCE_NOT_FOUND');
          if (body.expectedVersion !== plan.version)
            return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
          if (plan.state !== 'DRAFT') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          const items = toItems(body.items as Row[]);
          Object.assign(plan, {
            name: body.name,
            purpose: body.purpose,
            environment: body.environment,
            items,
            budgetTotal: total(items),
            budgetRevision: plan.budgetRevision + 1,
            version: plan.version + 1,
          });
          return ack('PLAN', plan.id, plan.version, plan.state);
        },
        loseNext.delete('update'),
      ),
    [`POST ${base}/plan/actions`]: (route, call) =>
      command(
        route,
        call,
        'action',
        (body) => only(body, ['expectedVersion', 'action', 'reason']),
        (body) => {
          const plan = state.plan;
          if (!plan) return refuse(404, 'RESOURCE_NOT_FOUND');
          if (body.expectedVersion !== plan.version)
            return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
          const next = { APPROVE: ['DRAFT', 'APPROVED'], OPEN: ['APPROVED', 'FUNDRAISING'] }[
            body.action as 'APPROVE' | 'OPEN'
          ];
          if (!next || plan.state !== next[0]) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          plan.state = next[1] as Plan['state'];
          if (plan.state === 'APPROVED') {
            plan.approvedById = rec.meta.user.id;
            plan.approvedAt = '2026-10-22T10:30:00.123456';
          }
          plan.version += 1;
          return ack('PLAN', plan.id, plan.version, plan.state);
        },
        loseNext.delete('action'),
      ),
  };
  for (let id = 601; id <= 640; id++)
    handlers[`PATCH ${base}/plan/items/${id}/progress`] = (route, call) =>
      command(
        route,
        call,
        `progress:${id}`,
        (body) => only(body, ['expectedVersion', 'workState']),
        (body) => {
          const plan = state.plan;
          const item = plan?.items.find((row) => row.id === id);
          if (!plan || !item) return refuse(404, 'RESOURCE_NOT_FOUND');
          if (body.expectedVersion !== item.version)
            return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
          item.workState = body.workState as Item['workState'];
          item.version += 1;
          plan.version += 1;
          return ack('BUDGET_ITEM', id, item.version, item.workState);
        },
      );
  return { state, sent, handlers, base, loseNext };
}

const approvedPlan = (eventId: number, overrides: Partial<Plan> = {}): Plan => ({
  id: 501,
  clanId: 3,
  eventId,
  version: 4,
  name: 'Kế hoạch giỗ cụ Lê Đình Thuận',
  purpose: 'Tổ chức giỗ, mời con cháu các chi về dâng hương.',
  environment: 'LIVE',
  state: 'FUNDRAISING',
  budgetRevision: 2,
  budgetTotal: 1_250_000,
  createdById: 1,
  approvedById: 1,
  approvedAt: '2026-10-20T09:15:00',
  items: [
    {
      id: 611,
      version: 1,
      position: 0,
      name: 'Mâm cỗ',
      description: 'Chuẩn bị bữa ăn',
      quantity: 2,
      unitCost: 500_000,
      plannedAmount: 1_000_000,
      assigneeId: coordinator.userId,
      assigneeName: coordinator.fullName,
      workState: 'IN_PROGRESS',
    },
    {
      id: 612,
      version: 0,
      position: 1,
      name: 'Hương hoa',
      description: null,
      quantity: 1,
      unitCost: 250_000,
      plannedAmount: 250_000,
      assigneeId: null,
      assigneeName: null,
      workState: 'TODO',
    },
  ],
  ...overrides,
});

const panel = (page: Page) => page.getByRole('tabpanel');
const ownerReads = {
  'GET /clans/3/events/responsible-candidates': answer(
    200,
    paged([{ userId: owner.meta.user.id, fullName: owner.meta.user.fullName }, coordinator]),
  ),
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('the owner drafts, edits, approves and opens a plan, then tracks each item', async ({
  page,
}, testInfo) => {
  const server = planServer(owner, 1);
  const traffic = await serve(page, owner, { ...server.handlers, ...ownerReads });
  await signIn(page, owner);
  await go(page, '/events/1');
  const infoTab = page.getByRole('tab', { name: 'Thông tin sự kiện', exact: true });
  const planTab = page.getByRole('tab', { name: 'Kế hoạch & dự toán', exact: true });
  await expect(infoTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.event-information-grid')).toBeVisible();
  // The plan is read only when its tab opens.
  expect(server.state.reads).toBe(0);
  await infoTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(planTab).toBeFocused();
  await expect(planTab).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/\/events\/1\?tab=plan$/);
  await expect(panel(page).getByText('Chưa có kế hoạch', { exact: true })).toBeVisible();
  await expect(panel(page)).toContainText('dự trù chi phí trước khi kêu gọi đóng góp');
  await panel(page).getByRole('button', { name: 'Lập kế hoạch', exact: true }).click();

  await page.getByLabel('Tên kế hoạch *', { exact: true }).fill('  Kế hoạch giỗ cụ Lê Đình Thuận ');
  // A line break would be refused by the server; the purpose stays one paragraph.
  await page
    .getByRole('textbox', { name: 'Mục đích *', exact: true })
    .fill('Tổ chức giỗ,\nmời con cháu các chi');
  await expect(page.getByRole('textbox', { name: 'Mục đích *', exact: true })).toHaveValue(
    'Tổ chức giỗ, mời con cháu các chi',
  );
  // SePay is off for this clan, so a declared transfer counts as real money.
  await expect(page.getByRole('radio', { name: 'Tiền thật', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText('Nhập tên hạng mục.', { exact: true })).toBeVisible();
  expect(server.sent).toHaveLength(0);
  await page.getByLabel('Tên hạng mục 1', { exact: true }).fill('Mâm cỗ');
  await page.getByLabel('Mô tả hạng mục 1', { exact: true }).fill('Chuẩn bị bữa ăn');
  await page.getByLabel('Số lượng hạng mục 1', { exact: true }).fill('2');
  await page.getByLabel('Đơn giá hạng mục 1', { exact: true }).fill('500.000');
  await expect(page.getByLabel('Đơn giá hạng mục 1', { exact: true })).toHaveValue('500000');
  await page
    .getByLabel('Người phụ trách hạng mục 1', { exact: true })
    .selectOption(String(coordinator.userId));
  await page.getByRole('button', { name: 'Thêm hạng mục', exact: true }).click();
  await expect(page.getByLabel('Tên hạng mục 2', { exact: true })).toBeFocused();
  await page.getByLabel('Tên hạng mục 2', { exact: true }).fill('Hương hoa');
  await page.getByLabel('Đơn giá hạng mục 2', { exact: true }).fill('200000');
  await expect(page.locator('.finance-editor-total')).toContainText('1.200.000 đ');
  await expect(page.getByLabel('Thành tiền hạng mục 1', { exact: true })).toHaveText('1.000.000 đ');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('plan-editor-1280.png') });
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText(/Đã lập kế hoạch nháp\./)).toBeVisible();
  expect(server.sent[0]).toMatchObject({
    method: 'POST',
    path: '/clans/3/events/1/finance/plan',
    type: expect.stringContaining('application/json'),
  });
  expect(server.sent[0]!.body).toEqual({
    name: 'Kế hoạch giỗ cụ Lê Đình Thuận',
    purpose: 'Tổ chức giỗ, mời con cháu các chi',
    environment: 'LIVE',
    items: [
      {
        name: 'Mâm cỗ',
        description: 'Chuẩn bị bữa ăn',
        quantity: 2,
        unitCost: 500000,
        assigneeId: coordinator.userId,
      },
      { name: 'Hương hoa', quantity: 1, unitCost: 200000 },
    ],
  });
  const table = page.locator('.finance-table');
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.locator('tbody tr').first()).toContainText(coordinator.fullName);
  await expect(table.locator('tfoot')).toContainText('1.200.000 đ');
  await expect(page.locator('.finance-plan-badges')).toContainText('Bản nháp');

  await page.getByRole('button', { name: 'Sửa dự toán', exact: true }).click();
  await expect(page.getByLabel('Tên hạng mục 2', { exact: true })).toHaveValue('Hương hoa');
  await page.getByLabel('Đơn giá hạng mục 2', { exact: true }).fill('250000');
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText('Đã lưu dự toán nháp.', { exact: true })).toBeVisible();
  expect(server.sent[1]).toMatchObject({ method: 'PUT', body: { expectedVersion: 0 } });
  await expect(table.locator('tfoot')).toContainText('1.250.000 đ');

  await page.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  const approve = page.getByRole('dialog', { name: 'Duyệt dự toán?' });
  await expect(approve).toContainText('1.250.000 đ');
  await approve.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(page.getByText(/Đã duyệt dự toán\./)).toBeVisible();
  expect(server.sent[2]!.body).toEqual({
    expectedVersion: 1,
    action: 'APPROVE',
    reason: 'Thống nhất dự toán của sự kiện',
  });
  await expect(page.getByRole('button', { name: 'Sửa dự toán', exact: true })).toHaveCount(0);
  await expect(page.locator('.finance-facts')).toContainText('22/10/2026 · 10:30');

  await page.getByRole('button', { name: 'Mở thu đóng góp', exact: true }).click();
  const open = page.getByRole('dialog', { name: 'Mở thu đóng góp?' });
  await open
    .getByRole('textbox', { name: 'Lý do (ghi vào lịch sử kế hoạch)' })
    .fill('Bắt đầu nhận đóng góp');
  await open.getByRole('button', { name: 'Mở thu', exact: true }).click();
  await expect(open).toBeHidden();
  await expect(page.getByText('Đã mở thu đóng góp theo dự toán đã duyệt.')).toBeVisible();
  expect(server.sent[3]!.body).toEqual({
    expectedVersion: 2,
    action: 'OPEN',
    reason: 'Bắt đầu nhận đóng góp',
  });
  await expect(page.locator('.finance-plan-badges')).toContainText('Đang mở thu');
  await expect(page.getByRole('link', { name: 'Đến mục Đóng góp' })).toBeVisible();

  const first = server.state.plan!.items[0]!;
  await page
    .getByRole('combobox', { name: 'Tiến độ: Mâm cỗ', exact: true })
    .selectOption('IN_PROGRESS');
  await expect(page.getByText('Đã lưu tiến độ “Mâm cỗ”: Đang làm.')).toBeVisible();
  expect(server.sent[4]).toMatchObject({
    method: 'PATCH',
    path: `/clans/3/events/1/finance/plan/items/${first.id}/progress`,
    body: { expectedVersion: 0, workState: 'IN_PROGRESS' },
  });
  await expect(page.getByRole('combobox', { name: 'Tiến độ: Mâm cỗ', exact: true })).toHaveValue(
    'IN_PROGRESS',
  );

  // Five actions, five keys; every write carried one.
  const keys = server.sent.map((item) => item.key);
  expect(keys.every((key) => keyPattern.test(key))).toBe(true);
  expect(new Set(keys).size).toBe(5);
  expect(traffic.writes).toHaveLength(5);
  expect(traffic.unauthorized).toEqual([]);
  expect(traffic.misses).toEqual([]);
  await expectPlainWords(page, 'kế hoạch đang mở thu');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('plan-owner-1280.png') });
});

test('a lost answer is resent with the same key and body; a stale plan is reloaded to choose again', async ({
  page,
}) => {
  const server = planServer(
    owner,
    1,
    approvedPlan(1, { state: 'DRAFT', version: 3, approvedAt: null, approvedById: null }),
  );
  await serve(page, owner, { ...server.handlers, ...ownerReads });
  await signIn(page, owner);
  await go(page, '/events/1?tab=plan');
  await expect(page.locator('.finance-plan-badges')).toContainText('Bản nháp');

  server.loseNext.add('action');
  await page.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  const approve = page.getByRole('dialog', { name: 'Duyệt dự toán?' });
  await approve.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  await expect(approve.getByText('Chưa kết nối được', { exact: true })).toBeVisible();
  await approve.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(page.locator('.finance-plan-badges')).toContainText('Đã duyệt');
  // The second press replayed the first command: same key, byte-identical body, applied once.
  expect(server.sent).toHaveLength(2);
  expect(server.sent[1]!.key).toBe(server.sent[0]!.key);
  expect(server.sent[1]!.raw).toBe(server.sent[0]!.raw);
  expect(server.state.plan!.version).toBe(4);

  // Someone changes the plan elsewhere; this screen still shows version 4.
  Object.assign(server.state.plan!, { version: 5, name: 'Kế hoạch giỗ (đã chỉnh ở nơi khác)' });
  await page.getByRole('button', { name: 'Mở thu đóng góp', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Mở thu đóng góp?' })
    .getByRole('button', { name: 'Mở thu', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Mở thu đóng góp?' })).toBeHidden();
  await expect(panel(page)).toContainText('vừa được cập nhật ở nơi khác nên chưa mở thu');
  await expect(panel(page).locator('.finance-plan-title h2')).toHaveText(
    'Kế hoạch giỗ (đã chỉnh ở nơi khác)',
  );
  expect(server.sent[2]!.body).toMatchObject({ expectedVersion: 4, action: 'OPEN' });
  await page.getByRole('button', { name: 'Mở thu đóng góp', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Mở thu đóng góp?' })
    .getByRole('button', { name: 'Mở thu', exact: true })
    .click();
  await expect(page.locator('.finance-plan-badges')).toContainText('Đang mở thu');
  expect(server.sent[3]!.body).toMatchObject({ expectedVersion: 5, action: 'OPEN' });
  expect(server.sent[3]!.key).not.toBe(server.sent[2]!.key);
  await expectPlainWords(page, 'kế hoạch sau xung đột');
});

test('a save that meets a newer draft keeps what was typed until the owner saves again', async ({
  page,
}) => {
  const server = planServer(
    owner,
    1,
    approvedPlan(1, { state: 'DRAFT', version: 0, approvedAt: null, approvedById: null }),
  );
  await serve(page, owner, { ...server.handlers, ...ownerReads });
  await signIn(page, owner);
  await go(page, '/events/1?tab=plan');
  await page.getByRole('button', { name: 'Sửa dự toán', exact: true }).click();
  await page.getByLabel('Tên hạng mục 2', { exact: true }).fill('Hương hoa, nến');
  server.state.plan!.version = 1;
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText(/vừa được cập nhật ở nơi khác nên chưa lưu/)).toBeVisible();
  await expect(page.getByLabel('Tên hạng mục 2', { exact: true })).toHaveValue('Hương hoa, nến');
  await expect(page.getByText(/Bấm “Lưu dự toán nháp” lần nữa/)).toBeVisible();
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText('Đã lưu dự toán nháp.', { exact: true })).toBeVisible();
  expect(
    server.sent.map((item) => (item.body as { expectedVersion: number }).expectedVersion),
  ).toEqual([0, 1]);
  expect(server.sent[1]!.key).not.toBe(server.sent[0]!.key);
  await expect(page.locator('.finance-table tbody tr').nth(1)).toContainText('Hương hoa, nến');
});

test('opening collection waits for a published event, and a failed read can be retried', async ({
  page,
}) => {
  const event = {
    id: 88,
    clanId: 3,
    organizerId: owner.meta.user.id,
    name: 'Họp mặt đầu xuân',
    type: 'CLAN_MEETING',
    status: 'DRAFT',
    startTime: '2027-02-10T08:00:00',
    version: 0,
    timeZone: 'Asia/Ho_Chi_Minh',
  };
  const server = planServer(owner, 88, approvedPlan(88, { state: 'APPROVED', version: 1 }));
  server.state.failReads = true;
  await serve(page, owner, {
    ...server.handlers,
    'GET /clans/3/events/88': answer(200, event),
  });
  await signIn(page, owner);
  await go(page, '/events/88?tab=plan');
  await expect(panel(page).getByText('Chưa tải được kế hoạch của sự kiện')).toBeVisible();
  server.state.failReads = false;
  await panel(page).getByRole('button', { name: 'Thử lại', exact: true }).click();
  const open = page.getByRole('button', { name: 'Mở thu đóng góp', exact: true });
  await expect(open).toBeDisabled();
  await expect(panel(page)).toContainText('Công bố sự kiện trước khi mở thu đóng góp.');
  expect(server.sent).toHaveLength(0);
});

test('a member reads an approved plan without owner tools, and sees no draft', async ({ page }) => {
  const one = planServer(member, 1, approvedPlan(1));
  // A draft is hidden from members: the server answers as if there were no plan.
  const two = planServer(member, 2, null);
  const traffic = await serve(page, member, { ...one.handlers, ...two.handlers });
  await signIn(page, member);
  await go(page, '/events/1?tab=plan');
  await expect(panel(page).locator('.finance-plan-title h2')).toHaveText(
    'Kế hoạch giỗ cụ Lê Đình Thuận',
  );
  await expect(page.locator('.finance-plan-badges')).toContainText('Đang mở thu');
  const rows = page.locator('.finance-table tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(coordinator.fullName);
  await expect(rows.first()).toContainText('Đang làm');
  await expect(page.locator('.finance-table tfoot')).toContainText('1.250.000 đ');
  await expect(panel(page).getByRole('combobox')).toHaveCount(0);
  for (const name of ['Sửa dự toán', 'Duyệt dự toán', 'Mở thu đóng góp', 'Lập kế hoạch'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Đến mục Đóng góp' })).toHaveCount(0);
  await expectPlainWords(page, 'kế hoạch thành viên');
  await expectNoSideScroll(page);
  await page.screenshot({ path: test.info().outputPath('plan-member-1280.png') });

  await go(page, '/events/2?tab=plan');
  await expect(panel(page).getByText('Chưa có kế hoạch', { exact: true })).toBeVisible();
  await expect(panel(page)).toContainText('sẽ hiện ở đây sau khi chủ dòng họ duyệt');
  // Members never ask for owner-only lists, and write nothing.
  const asked = traffic.calls.map((call) => call.path);
  expect(asked.some((path) => /responsible-candidates|bank-hub/.test(path))).toBe(false);
  expect(traffic.writes).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('a campaign that needs the event plan says so and leads to the plan tab', async ({ page }) => {
  const campaign = {
    id: 9,
    clanId: 3,
    version: 0,
    status: 'DRAFT',
    name: 'Quỹ giỗ cụ Lê Đình Thuận',
    purpose: 'Chuẩn bị lễ giỗ chung của dòng họ.',
    cancellationRules: 'Nếu đợt bị hủy, ban liên lạc liên hệ từng người để hoàn lại.',
    supportContact: 'Ban liên lạc họ Lê Đình (thông tin hư cấu)',
    currency: 'VND',
    targetAmount: 1_000_000,
    eventId: 1,
    fundAccountVersionId: 1,
    fundAccountVersion: 0,
    opensAt: '2026-10-23T08:00:00',
    closesAt: '2026-12-30T08:00:00',
    openedAt: null,
    closedAt: null,
    cancelledAt: null,
    cancelReason: null,
  };
  const server = planServer(owner, 1);
  const opened: Call[] = [];
  await serve(page, owner, {
    ...server.handlers,
    'GET /clans/3/donation-campaigns?page=0&size=20': answer(200, paged([campaign])),
    'GET /clans/3/donation-campaigns/9/summary': answer(200, {
      originalReceived: 0,
      completedRefund: 0,
      refundReserved: 0,
      allocationOut: 0,
      allocationIn: 0,
      netRecordedReceived: 0,
      purposeRecordedAmount: 0,
      basis: 'OWNER_RECONCILED_NOT_BANK_BALANCE',
    }),
    'POST /clans/3/donation-campaigns/9/open': async (route, call) => {
      opened.push(call);
      await route.fulfill({
        status: 409,
        json: envelope(409, null, 'EVENT_FINANCE_STATE_CONFLICT'),
      });
    },
  });
  await signIn(page, owner);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Mở tiếp nhận', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Mở tiếp nhận đóng góp?' });
  await dialog.getByRole('button', { name: 'Mở tiếp nhận', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Sự kiện cần dự toán đã duyệt và đang mở thu',
  );
  expect(opened).toHaveLength(1);
  expect(opened[0]!.body).toEqual({ expectedVersion: 0 });
  await expectPlainWords(page, 'đợt chờ kế hoạch');
  await dialog.getByRole('link', { name: 'Mở kế hoạch & dự toán của sự kiện' }).click();
  await expect(page).toHaveURL(/\/events\/1\?tab=plan$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Kế hoạch & dự toán', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).getByText('Chưa có kế hoạch', { exact: true })).toBeVisible();
  await expect(
    panel(page).getByRole('button', { name: 'Lập kế hoạch', exact: true }),
  ).toBeVisible();
});
