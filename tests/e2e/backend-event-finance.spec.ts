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
type Cash = {
  id: number;
  version: number;
  planId: number;
  method: 'CASH';
  source: 'OWNER_ATTESTED';
  state: 'PENDING' | 'CONFIRMED' | 'REJECTED';
  donorId: number;
  donorName: string | null;
  collectedById: number;
  collectedByName: string | null;
  recordedById: number;
  recordedByName: string | null;
  confirmedById: number | null;
  receiptNumber: string;
  amount: number;
  refundedAmount: number;
  receivedAt: string;
  confirmedAt: string | null;
  note: string;
  decisionReason: string | null;
};
type Proof = {
  id: number;
  purpose: 'CASH_RECEIPT' | 'CASH_REFUND';
  cashContributionId: number;
  mime: string;
  sizeBytes: number;
  state: 'PENDING' | 'READY' | 'FAILED';
  /** The receipt version the proof was reserved for. */
  target: number;
  uploaded: boolean;
  used: boolean;
};
type Sent = { method: string; path: string; key: string; raw: string; body: unknown; type: string };
type Reply = { status: number; data?: unknown; errorCode?: string };
const storage = 'http://127.0.0.1:19000';
const png = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4ea0000000049454e44ae426082',
  'hex',
);
const cashFields = [
  'expectedVersion',
  'donorId',
  'collectedById',
  'receiptNumber',
  'amount',
  'receivedAt',
  'note',
];
const actionFields: Record<string, string[]> = {
  CONFIRM: ['expectedVersion', 'action', 'reason', 'proofId'],
  REJECT: ['expectedVersion', 'action', 'reason'],
  REFUND: ['expectedVersion', 'action', 'reason', 'proofId', 'amount', 'reference', 'occurredAt'],
};
const exactly = (value: unknown, fields: string[]) =>
  only(value, fields) && fields.every((key) => key in (value as object));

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
  const state = {
    plan: initial,
    reads: 0,
    failReads: false,
    cash: [] as Cash[],
    proofs: [] as Proof[],
    storageDown: false,
  };
  const sent: Sent[] = [];
  /** Reserve and finalize: no Idempotency-Key, no replay promise. */
  const proofCalls: { path: string; key?: string; body: unknown; status: number }[] = [];
  const seen = new Map<string, { op: string; raw: string; reply: Reply }>();
  const base = `/clans/3/events/${eventId}/finance`;
  const names = new Map([
    [coordinator.userId, coordinator.fullName],
    [owner.meta.user.id, owner.meta.user.fullName],
    [member.meta.user.id, member.meta.user.fullName],
  ]);
  const ownerView = rec.meta.user.id === owner.meta.user.id;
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

  // Thu tiền mặt (§5) and its evidence (§7): every cash command also touches the plan version.
  const reply = (route: Route, status: number, data: unknown, errorCode?: string) =>
    route.fulfill({ status, json: envelope(status, data, errorCode) });
  const view = (row: Cash) => ({
    ...row,
    proofIds: state.proofs
      .filter((proof) => proof.cashContributionId === row.id && proof.state === 'READY')
      .map((proof) => proof.id),
  });
  const proofView = (proof: Proof) => ({
    id: proof.id,
    version: 0,
    planId: 501,
    purpose: proof.purpose,
    cashContributionId: proof.cashContributionId,
    mime: proof.mime,
    sizeBytes: proof.sizeBytes,
    state: proof.state,
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const visible = (row?: Cash) => row && (ownerView || row.donorId === rec.meta.user.id);
  const newestFirst = (rows: Cash[]) => [...rows].sort((a, b) => b.id - a.id).map(view);
  const listQuery = (call: Call) => call.query.toString() === 'page=0&size=20';
  handlers[`GET ${base}/cash-contributions`] = (route, call) => {
    if (!ownerView) return reply(route, 403, null, 'ACCESS_DENIED');
    if (!state.plan || !listQuery(call)) return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    return reply(route, 200, paged(newestFirst(state.cash)));
  };
  handlers[`GET ${base}/cash-contributions/me`] = (route, call) => {
    if (!state.plan || !listQuery(call)) return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    const mine = state.cash.filter((row) => row.donorId === rec.meta.user.id);
    return reply(route, 200, paged(newestFirst(mine)));
  };
  handlers[`GET ${base}/report`] = (route) => {
    if (!state.plan || (!ownerView && state.plan.state === 'DRAFT'))
      return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    const received = state.cash
      .filter((row) => row.state === 'CONFIRMED')
      .reduce((sum, row) => sum + row.amount, 0);
    const refunded = state.cash.reduce((sum, row) => sum + row.refundedAmount, 0);
    const cash = { received, refunded, spent: 0, returned: 0, balance: received - refunded };
    return reply(route, 200, {
      planId: 501,
      eventId,
      cash: { ...cash, available: cash.balance, refundReserved: 0, expenseReserved: 0 },
      basis: 'RECORDED_EVENT_FINANCE_NOT_BANK_BALANCE',
    });
  };
  handlers[`POST ${base}/cash-contributions`] = (route, call) =>
    command(
      route,
      call,
      'cash-create',
      (body) => exactly(body, cashFields),
      (body) => {
        const plan = state.plan;
        if (!ownerView) return refuse(403, 'ACCESS_DENIED');
        if (!plan) return refuse(404, 'RESOURCE_NOT_FOUND');
        if (body.expectedVersion !== plan.version)
          return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
        if (plan.state !== 'FUNDRAISING') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
        const donor = names.get(body.donorId as number);
        const collector = names.get(body.collectedById as number);
        if (
          !donor ||
          !collector ||
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(body.receivedAt as string)
        )
          return refuse(400, 'INVALID_EVENT_FINANCE_REQUEST');
        if (state.cash.some((row) => row.receiptNumber === body.receiptNumber))
          return refuse(409, 'EVENT_FINANCE_COMMAND_CONFLICT');
        const row: Cash = {
          id: 801 + state.cash.length,
          version: 0,
          planId: plan.id,
          method: 'CASH',
          source: 'OWNER_ATTESTED',
          state: 'PENDING',
          donorId: body.donorId as number,
          donorName: donor,
          collectedById: body.collectedById as number,
          collectedByName: collector,
          recordedById: rec.meta.user.id,
          recordedByName: rec.meta.user.fullName,
          confirmedById: null,
          receiptNumber: body.receiptNumber as string,
          amount: body.amount as number,
          refundedAmount: 0,
          receivedAt: body.receivedAt as string,
          confirmedAt: null,
          note: body.note as string,
          decisionReason: null,
        };
        state.cash.push(row);
        plan.version += 1;
        return { ...ack('CASH_CONTRIBUTION', row.id, 0, 'PENDING'), status: 201 };
      },
      loseNext.delete('cash-create'),
    );
  handlers[`POST ${base}/proof-uploads`] = async (route, call) => {
    const body = call.body as Record<string, unknown>;
    const answer = async (status: number, data: unknown, errorCode?: string) => {
      proofCalls.push({ path: call.path, key: call.headers['idempotency-key'], body, status });
      await reply(route, status, data, errorCode);
    };
    if (!ownerView) return answer(403, null, 'ACCESS_DENIED');
    if (!exactly(body, ['expectedVersion', 'purpose', 'cashContributionId', 'mime', 'sizeBytes']))
      return answer(400, null, 'INVALID_EVENT_FINANCE_REQUEST');
    if (state.storageDown) return answer(503, null, 'EVENT_FINANCE_STORAGE_UNAVAILABLE');
    const row = state.cash.find((item) => item.id === body.cashContributionId);
    if (!row) return answer(404, null, 'RESOURCE_NOT_FOUND');
    if (body.expectedVersion !== row.version)
      return answer(409, null, 'EVENT_FINANCE_VERSION_CONFLICT');
    const purpose = body.purpose as Proof['purpose'];
    if (row.state !== (purpose === 'CASH_RECEIPT' ? 'PENDING' : 'CONFIRMED'))
      return answer(409, null, 'EVENT_FINANCE_STATE_CONFLICT');
    const proof: Proof = {
      id: 901 + state.proofs.length,
      purpose,
      cashContributionId: row.id,
      mime: body.mime as string,
      sizeBytes: body.sizeBytes as number,
      state: 'PENDING',
      target: row.version,
      uploaded: false,
      used: false,
    };
    state.proofs.push(proof);
    return answer(201, {
      proof: proofView(proof),
      upload: {
        url: `${storage}/event-finance/${proof.id}?X-Amz-Signature=fixture`,
        httpMethod: 'PUT',
        expiresAt: '2099-01-01T00:00:00Z',
        requiredHeaders: { 'content-type': proof.mime },
      },
    });
  };
  for (let id = 801; id <= 820; id++) {
    handlers[`GET ${base}/cash-contributions/${id}`] = (route) => {
      const row = state.cash.find((item) => item.id === id);
      return visible(row)
        ? reply(route, 200, view(row!))
        : reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    };
    handlers[`POST ${base}/cash-contributions/${id}/actions`] = (route, call) =>
      command(
        route,
        call,
        `cash-action:${id}`,
        (body) => exactly(body, actionFields[(body as { action?: string }).action ?? ''] ?? []),
        (body) => {
          const plan = state.plan;
          const row = state.cash.find((item) => item.id === id);
          if (!ownerView) return refuse(403, 'ACCESS_DENIED');
          if (!plan || !row) return refuse(404, 'RESOURCE_NOT_FOUND');
          if (plan.state === 'SETTLED') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          if (body.expectedVersion !== row.version)
            return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
          const proof = (purpose: Proof['purpose']) =>
            state.proofs.find(
              (item) =>
                item.id === body.proofId &&
                item.state === 'READY' &&
                item.purpose === purpose &&
                item.cashContributionId === id &&
                item.target === row.version &&
                !item.used,
            );
          if (body.action === 'REJECT') {
            if (row.state !== 'PENDING') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
            Object.assign(row, { state: 'REJECTED', decisionReason: body.reason });
          } else if (body.action === 'CONFIRM') {
            if (row.state !== 'PENDING') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
            const used = proof('CASH_RECEIPT');
            if (!used) return refuse(409, 'EVENT_FINANCE_PROOF_REQUIRED');
            used.used = true;
            Object.assign(row, {
              state: 'CONFIRMED',
              confirmedById: rec.meta.user.id,
              confirmedAt: '2026-10-22T10:25:00.123456',
            });
          } else {
            if (row.state !== 'CONFIRMED') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
            if (
              (body.amount as number) > row.amount - row.refundedAmount ||
              (body.occurredAt as string) < row.receivedAt
            )
              return refuse(409, 'EVENT_FINANCE_INSUFFICIENT_FUNDS');
            const used = proof('CASH_REFUND');
            if (!used) return refuse(409, 'EVENT_FINANCE_PROOF_REQUIRED');
            used.used = true;
            row.refundedAmount += body.amount as number;
          }
          row.version += 1;
          plan.version += 1;
          return ack('CASH_CONTRIBUTION', id, row.version, row.state);
        },
        loseNext.delete('cash-action'),
      );
  }
  for (let id = 901; id <= 920; id++) {
    handlers[`POST ${base}/proof-uploads/${id}/finalize`] = async (route, call) => {
      const body = call.body as Record<string, unknown>;
      const answer = async (status: number, data: unknown, errorCode?: string) => {
        proofCalls.push({ path: call.path, key: call.headers['idempotency-key'], body, status });
        await reply(route, status, data, errorCode);
      };
      const proof = state.proofs.find((item) => item.id === id);
      const row = state.cash.find((item) => item.id === proof?.cashContributionId);
      if (!proof || !row || !ownerView) return answer(404, null, 'RESOURCE_NOT_FOUND');
      if (!exactly(body, ['expectedVersion']))
        return answer(400, null, 'INVALID_EVENT_FINANCE_REQUEST');
      if (proof.state === 'READY') return answer(200, proofView(proof));
      if (proof.state === 'FAILED') return answer(409, null, 'EVENT_FINANCE_STATE_CONFLICT');
      if (state.storageDown || !proof.uploaded) {
        proof.state = 'FAILED';
        return answer(503, null, 'EVENT_FINANCE_STORAGE_UNAVAILABLE');
      }
      if (body.expectedVersion !== proof.target || row.version !== proof.target)
        return answer(409, null, 'EVENT_FINANCE_VERSION_CONFLICT');
      proof.state = 'READY';
      return answer(200, proofView(proof));
    };
    handlers[`GET ${base}/proofs/${id}/download`] = (route) => {
      const proof = state.proofs.find((item) => item.id === id);
      const row = state.cash.find((item) => item.id === proof?.cashContributionId);
      if (!proof || !visible(row)) return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
      if (proof.state !== 'READY') return reply(route, 409, null, 'EVENT_FINANCE_PROOF_REQUIRED');
      if (state.storageDown) return reply(route, 503, null, 'EVENT_FINANCE_STORAGE_UNAVAILABLE');
      return reply(route, 200, {
        url: `${storage}/event-finance/${id}?X-Amz-Signature=download`,
        httpMethod: 'GET',
        expiresAt: '2099-01-01T00:00:00Z',
        requiredHeaders: {},
      });
    };
  }
  return { state, sent, handlers, base, loseNext, proofCalls };
}

/** The private evidence store: PUT marks the proof uploaded, GET hands back a small PNG. */
async function serveStorage(page: Page, server: ReturnType<typeof planServer>) {
  const calls: { method: string; url: string; headers: Record<string, string>; size: number }[] =
    [];
  await page.route(`${storage}/**`, async (route) => {
    const request = route.request();
    calls.push({
      method: request.method(),
      url: request.url(),
      headers: request.headers(),
      size: request.postDataBuffer()?.length ?? 0,
    });
    const id = Number(/\/event-finance\/(\d+)\?/.exec(request.url())?.[1]);
    if (request.method() === 'PUT') {
      const proof = server.state.proofs.find((item) => item.id === id);
      if (proof) proof.uploaded = true;
      return route.fulfill({ status: 200, body: '' });
    }
    return route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
      body: png,
    });
  });
  return calls;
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

// Thu tiền mặt (part 2 of event finance, tài liệu 15 mục 5 và 7).
const cashReads = {
  'GET /clans/3/events/responsible-candidates': answer(
    200,
    paged([
      { userId: owner.meta.user.id, fullName: owner.meta.user.fullName },
      { userId: member.meta.user.id, fullName: member.meta.user.fullName },
      coordinator,
    ]),
  ),
};
const waiting = (id: number, overrides: Partial<Cash> = {}): Cash => ({
  id,
  version: 0,
  planId: 501,
  method: 'CASH',
  source: 'OWNER_ATTESTED',
  state: 'PENDING',
  donorId: member.meta.user.id,
  donorName: member.meta.user.fullName,
  collectedById: coordinator.userId,
  collectedByName: coordinator.fullName,
  recordedById: owner.meta.user.id,
  recordedByName: owner.meta.user.fullName,
  confirmedById: null,
  receiptNumber: `PT-20261021-00${id - 800}`,
  amount: 300_000,
  refundedAmount: 0,
  receivedAt: '2026-10-21T08:30:00',
  confirmedAt: null,
  note: 'Nộp trực tiếp tại nhà thờ họ',
  decisionReason: null,
  ...overrides,
});
const fact = (page: Page, label: string) =>
  page.locator('.finance-cash .finance-facts > div').filter({ hasText: label }).locator('dd');
const proofFile = (name: string) => ({ name, mimeType: 'image/png', buffer: png });

async function openCash(page: Page, rec: Recording, server: ReturnType<typeof planServer>) {
  const uploads = await serveStorage(page, server);
  const traffic = await serve(page, rec, {
    ...server.handlers,
    ...(rec === owner ? cashReads : {}),
  });
  await signIn(page, rec);
  await go(page, '/events/1?tab=cash');
  return { traffic, uploads };
}

test('the owner writes a cash receipt, confirms it with evidence, refunds part of it and rejects another', async ({
  page,
}, testInfo) => {
  const server = planServer(owner, 1, approvedPlan(1));
  const { traffic, uploads } = await openCash(page, owner, server);
  await expect(page.getByRole('tab', { name: 'Thu tiền mặt', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).getByText('Chưa có phiếu tiền mặt nào', { exact: true })).toBeVisible();
  await expect(fact(page, 'Đã thu tiền mặt')).toHaveText('0 đ');

  // A receipt: who gave the money, who took it in hand; it waits and does not count yet.
  await page.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  const form = page.locator('.finance-cash-form');
  await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await expect(form.getByText('Chọn người đóng góp.', { exact: true })).toBeVisible();
  await expect(form.getByText('Nhập số phiếu thu.', { exact: true })).toBeVisible();
  expect(server.sent).toHaveLength(0);
  await form.getByLabel('Người đóng góp *').selectOption(String(member.meta.user.id));
  await form.getByLabel('Người nhận tiền *').selectOption(String(coordinator.userId));
  await form.getByLabel('Số phiếu thu *').fill('PT-20261022-001');
  await form.getByLabel('Số tiền (đồng) *').fill('500.000');
  await expect(form.getByLabel('Số tiền (đồng) *')).toHaveValue('500000');
  await expect(form.locator('.finance-cash-hint')).toHaveText('500.000 đ');
  // The time defaults to now on the Vietnam clock (the test clock is 22/10/2026 10:19).
  await expect(form.getByLabel('Ngày giờ nhận tiền (giờ Việt Nam) *')).toHaveValue(
    '2026-10-22T10:19',
  );
  await form.getByLabel('Ghi chú *').fill('Chị Ngọc nộp trực tiếp,\ncho anh phụ trách');
  await expect(form.getByLabel('Ghi chú *')).toHaveValue(
    'Chị Ngọc nộp trực tiếp, cho anh phụ trách',
  );
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('cash-form-1280.png') });
  await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await expect(page.getByText(/Đã ghi phiếu PT-20261022-001: đang chờ xác nhận/)).toBeVisible();
  expect(server.sent[0]).toMatchObject({
    method: 'POST',
    path: '/clans/3/events/1/finance/cash-contributions',
    type: expect.stringContaining('application/json'),
  });
  expect(server.sent[0]!.body).toEqual({
    expectedVersion: 4,
    donorId: member.meta.user.id,
    collectedById: coordinator.userId,
    receiptNumber: 'PT-20261022-001',
    amount: 500000,
    receivedAt: '2026-10-22T10:19:00',
    note: 'Chị Ngọc nộp trực tiếp, cho anh phụ trách',
  });
  const detail = page.locator('.finance-cash-detail');
  await expect(detail.getByRole('heading', { name: 'Phiếu PT-20261022-001' })).toBeVisible();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Chờ xác nhận');
  await expect(detail).toContainText('chưa được cộng vào số đã thu');
  const facts = detail.locator('.finance-cash-facts');
  for (const [label, value] of [
    ['Người đóng góp', member.meta.user.fullName],
    ['Người nhận tiền', coordinator.fullName],
    ['Người ghi nhận', owner.meta.user.fullName],
    ['Ngày giờ nhận tiền', '22/10/2026 · 10:19'],
  ])
    await expect(facts.locator('div').filter({ hasText: label }).locator('dd')).toHaveText(value);
  await expect(fact(page, 'Đã thu tiền mặt')).toHaveText('0 đ');
  await expect(fact(page, 'Chờ xác nhận')).toHaveText('1 phiếu · 500.000 đ');

  // Confirmation needs a proof: reserve → storage → finalize → CONFIRM, then it counts.
  await detail.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Xác nhận đã nhận tiền?' });
  await confirm.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(confirm.getByText('Chọn ảnh hoặc tệp PDF làm minh chứng.')).toBeVisible();
  expect(server.proofCalls).toHaveLength(0);
  await confirm.getByLabel('Minh chứng đã nhận tiền *').setInputFiles(proofFile('phieu-thu.png'));
  await confirm.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(
    page.getByText('Đã xác nhận phiếu PT-20261022-001: 500.000 đ được cộng vào số đã thu.'),
  ).toBeVisible();
  expect(server.proofCalls.map((call) => [call.path, call.status, call.key])).toEqual([
    ['/clans/3/events/1/finance/proof-uploads', 201, undefined],
    ['/clans/3/events/1/finance/proof-uploads/901/finalize', 200, undefined],
  ]);
  expect(server.proofCalls[0]!.body).toEqual({
    expectedVersion: 0,
    purpose: 'CASH_RECEIPT',
    cashContributionId: 801,
    mime: 'image/png',
    sizeBytes: png.length,
  });
  expect(server.proofCalls[1]!.body).toEqual({ expectedVersion: 0 });
  // The file went straight to storage, as raw bytes, without the app's sign-in.
  expect(
    uploads.map((call) => [
      call.method,
      call.size,
      call.headers['content-type'],
      call.headers.authorization,
    ]),
  ).toEqual([['PUT', png.length, 'image/png', undefined]]);
  expect(server.sent[1]!.body).toEqual({
    expectedVersion: 0,
    action: 'CONFIRM',
    reason: 'Đã đối chiếu phiếu thu và minh chứng',
    proofId: 901,
  });
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã xác nhận');
  await expect(fact(page, 'Đã thu tiền mặt')).toHaveText('500.000 đ');
  await expect(fact(page, 'Chờ xác nhận')).toHaveText('0 phiếu · 0 đ');
  await detail.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
  await expect(
    detail.getByRole('img', { name: 'Minh chứng 1 của phiếu PT-20261022-001' }),
  ).toBeVisible();
  expect(uploads[1]).toMatchObject({ method: 'GET' });
  expect(uploads[1]!.headers.authorization).toBeUndefined();
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('cash-confirmed-1280.png') });

  // Cash handed back: a new proof, no more than is left; the receipt stays confirmed.
  await detail.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  const refund = page.getByRole('dialog', { name: 'Ghi nhận hoàn tiền mặt?' });
  await expect(refund).toContainText('không phải lệnh chuyển tiền');
  await expect(refund.getByLabel('Số tiền hoàn (đồng) *')).toHaveValue('500000');
  await refund.getByLabel('Số tiền hoàn (đồng) *').fill('600000');
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await expect(refund.getByText('Tối đa 500.000 đ, phần chưa hoàn của phiếu.')).toBeVisible();
  await refund.getByLabel('Số tiền hoàn (đồng) *').fill('100000');
  await refund.getByLabel('Số chứng từ hoàn tiền *').fill('PH-20261022-001');
  await refund.getByLabel('Minh chứng đã trả lại tiền *').setInputFiles(proofFile('bien-nhan.png'));
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await expect(refund).toBeHidden();
  await expect(
    page.getByText('Đã ghi nhận hoàn 100.000 đ cho phiếu PT-20261022-001.'),
  ).toBeVisible();
  expect(server.proofCalls[2]!.body).toMatchObject({
    expectedVersion: 1,
    purpose: 'CASH_REFUND',
    cashContributionId: 801,
  });
  expect(server.sent[2]!.body).toEqual({
    expectedVersion: 1,
    action: 'REFUND',
    reason: 'Ghi nhận tiền đã trả lại người đóng góp',
    proofId: 902,
    amount: 100000,
    reference: 'PH-20261022-001',
    occurredAt: '2026-10-22T10:19:00',
  });
  await expect(fact(page, 'Đã hoàn lại')).toHaveText('100.000 đ');
  await expect(facts.locator('div').filter({ hasText: 'Đã hoàn lại' }).locator('dd')).toHaveText(
    '100.000 đ · còn 400.000 đ',
  );
  await expect(detail.getByRole('button', { name: /Xem minh chứng/ })).toHaveCount(2);

  // A second receipt, the owner's own, rejected with a reason: it never counts.
  await detail.getByRole('button', { name: 'Danh sách phiếu' }).click();
  await expect(page.locator('.finance-cash-table tbody tr').first()).toContainText(
    'đã hoàn 100.000 đ',
  );
  await page.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await form.getByLabel('Người đóng góp *').selectOption(String(owner.meta.user.id));
  await form.getByLabel('Người nhận tiền *').selectOption(String(owner.meta.user.id));
  await form.getByLabel('Số phiếu thu *').fill('PT-20261022-002');
  await form.getByLabel('Số tiền (đồng) *').fill('200000');
  await form.getByLabel('Ghi chú *').fill('Chủ họ tự nộp');
  await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await expect(page.getByText(/Đã ghi phiếu PT-20261022-002/)).toBeVisible();
  // The plan version after three cash commands, read again after each one.
  expect(server.sent[3]!.body).toMatchObject({
    expectedVersion: 7,
    receiptNumber: 'PT-20261022-002',
  });
  await detail.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  const reject = page.getByRole('dialog', { name: 'Từ chối phiếu thu?' });
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject.getByText('Nhập lý do từ chối.', { exact: true })).toBeVisible();
  await reject.getByLabel('Lý do từ chối *').fill('Phiếu ghi nhầm số tiền');
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject).toBeHidden();
  await expect(
    page.getByText('Đã từ chối phiếu PT-20261022-002. Phiếu không được cộng vào số đã thu.'),
  ).toBeVisible();
  expect(server.sent[4]!.body).toEqual({
    expectedVersion: 0,
    action: 'REJECT',
    reason: 'Phiếu ghi nhầm số tiền',
  });
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã từ chối');
  await expect(detail).toContainText('Phiếu ghi nhầm số tiền');
  await expect(fact(page, 'Đã thu tiền mặt')).toHaveText('500.000 đ');
  await detail.getByRole('button', { name: 'Danh sách phiếu' }).click();
  const rows = page.locator('.finance-cash-table tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Đã từ chối');
  await expect(rows.nth(1)).toContainText('Đã xác nhận');

  // Five actions, five keys; only commands carry one.
  const keys = server.sent.map((item) => item.key);
  expect(keys.every((key) => keyPattern.test(key))).toBe(true);
  expect(new Set(keys).size).toBe(5);
  expect(traffic.unauthorized).toEqual([]);
  expect(traffic.misses).toEqual([]);
  await expectPlainWords(page, 'thu tiền mặt của chủ họ');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('cash-owner-1280.png') });
});

test('without the evidence store nothing is confirmed; a lost answer is resent once; stale and duplicate input asks again', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1));
  server.state.cash.push(waiting(801), waiting(802, { amount: 150_000 }));
  server.state.storageDown = true;
  const { uploads } = await openCash(page, owner, server);
  await page.getByRole('button', { name: 'Xem phiếu PT-20261021-001', exact: true }).click();
  const detail = page.locator('.finance-cash-detail');
  await detail.getByRole('button', { name: 'Xác nhận đã nhận tiền', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Xác nhận đã nhận tiền?' });
  await confirm.getByLabel('Minh chứng đã nhận tiền *').setInputFiles(proofFile('phieu-thu.png'));
  await confirm.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  // The store is not set up: the dialog stays with the chosen file, nothing is confirmed.
  await expect(confirm.getByRole('alert')).toContainText('Kho lưu minh chứng chưa sẵn sàng');
  await expect(confirm.getByRole('alert')).toContainText('chưa cộng vào số đã thu');
  await expect(confirm.locator('.finance-cash-hint')).toContainText('phieu-thu.png');
  expect(server.sent).toHaveLength(0);
  expect(uploads).toHaveLength(0);
  expect(server.state.cash[0]!.state).toBe('PENDING');
  await expectPlainWords(page, 'kho minh chứng chưa sẵn sàng');

  // The store is back; the confirmation goes through but its answer is lost on the way.
  server.state.storageDown = false;
  server.loseNext.add('cash-action');
  await confirm.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(confirm.getByText('Chưa kết nối được', { exact: true })).toBeVisible();
  await confirm.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã xác nhận');
  // The second press reused the ready proof and replayed the same command: written once.
  expect(server.proofCalls.map((call) => call.status)).toEqual([503, 201, 200]);
  expect(uploads.filter((call) => call.method === 'PUT')).toHaveLength(1);
  expect(server.sent).toHaveLength(2);
  expect(server.sent[1]!.key).toBe(server.sent[0]!.key);
  expect(server.sent[1]!.raw).toBe(server.sent[0]!.raw);
  expect(server.state.cash[0]!.version).toBe(1);

  // The other receipt changed elsewhere: the refusal reloads it, and the owner chooses again.
  await detail.getByRole('button', { name: 'Danh sách phiếu' }).click();
  await page.getByRole('button', { name: 'Xem phiếu PT-20261021-002', exact: true }).click();
  server.state.cash[1]!.version = 1;
  await detail.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  const reject = page.getByRole('dialog', { name: 'Từ chối phiếu thu?' });
  await reject.getByLabel('Lý do từ chối *').fill('Nộp trùng với phiếu khác');
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject).toBeHidden();
  await expect(panel(page)).toContainText(
    'Phiếu vừa được cập nhật ở nơi khác nên chưa từ chối. Dữ liệu đã được tải lại',
  );
  expect(server.sent[2]!.body).toMatchObject({ expectedVersion: 0, action: 'REJECT' });
  await detail.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await reject.getByLabel('Lý do từ chối *').fill('Nộp trùng với phiếu khác');
  // A double press sends one command.
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).dblclick();
  await expect(reject).toBeHidden();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã từ chối');
  expect(server.sent).toHaveLength(4);
  expect(server.sent[3]!.body).toMatchObject({ expectedVersion: 1, action: 'REJECT' });
  expect(server.sent[3]!.key).not.toBe(server.sent[2]!.key);

  // A receipt number already used in the clan keeps what was typed until it is changed.
  await detail.getByRole('button', { name: 'Danh sách phiếu' }).click();
  await page.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  const form = page.locator('.finance-cash-form');
  await form.getByLabel('Người đóng góp *').selectOption(String(member.meta.user.id));
  await form.getByLabel('Người nhận tiền *').selectOption(String(owner.meta.user.id));
  await form.getByLabel('Số phiếu thu *').fill('PT-20261021-001');
  await form.getByLabel('Số tiền (đồng) *').fill('100000');
  await form.getByLabel('Ghi chú *').fill('Nộp thêm');
  await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('Số phiếu thu này đã có trong dòng họ');
  await expect(form.getByLabel('Ghi chú *')).toHaveValue('Nộp thêm');
  await form.getByLabel('Số phiếu thu *').fill('PT-20261021-003');
  await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await expect(page.getByText(/Đã ghi phiếu PT-20261021-003/)).toBeVisible();
  expect(server.sent[5]!.key).not.toBe(server.sent[4]!.key);
  await expectPlainWords(page, 'thu tiền mặt sau xung đột');
});

test('a member sees only the cash receipts written for them, with their evidence, and no owner tools', async ({
  page,
}, testInfo) => {
  const server = planServer(member, 1, approvedPlan(1));
  server.state.cash.push(
    waiting(801, {
      state: 'CONFIRMED',
      version: 1,
      confirmedById: owner.meta.user.id,
      confirmedAt: '2026-10-21T09:00:00.5',
    }),
    waiting(802, { donorId: coordinator.userId, donorName: coordinator.fullName }),
  );
  server.state.proofs.push({
    id: 901,
    purpose: 'CASH_RECEIPT',
    cashContributionId: 801,
    mime: 'image/png',
    sizeBytes: png.length,
    state: 'READY',
    target: 0,
    uploaded: true,
    used: true,
  });
  const { traffic, uploads } = await openCash(page, member, server);
  await expect(panel(page).getByRole('heading', { name: 'Phiếu tiền mặt của tôi' })).toBeVisible();
  const rows = page.locator('.finance-cash-table tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('PT-20261021-001');
  await expect(rows.first()).toContainText('Đã xác nhận');
  await expect(page.locator('.finance-cash .finance-facts')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ghi phiếu thu', exact: true })).toHaveCount(0);
  await rows.first().getByRole('button', { name: 'Xem phiếu PT-20261021-001' }).click();
  const detail = page.locator('.finance-cash-detail');
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã xác nhận');
  await expect(
    detail.locator('.finance-cash-facts div').filter({ hasText: 'Người xác nhận' }).locator('dd'),
  ).toHaveText(`${owner.meta.user.fullName} · 21/10/2026 · 09:00`);
  for (const name of ['Xác nhận đã nhận tiền', 'Từ chối phiếu', 'Ghi nhận hoàn tiền'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  await detail.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
  await expect(detail.getByRole('img', { name: /Minh chứng 1 của phiếu/ })).toBeVisible();
  expect(uploads.map((call) => [call.method, call.headers.authorization])).toEqual([
    ['GET', undefined],
  ]);
  // A member never asks for the owner's lists, and writes nothing.
  const asked = traffic.calls.map((call) => `${call.path}?${call.query}`);
  expect(asked).toContain('/clans/3/events/1/finance/cash-contributions/me?page=0&size=20');
  expect(asked.some((path) => /\/finance\/cash-contributions\?/.test(path))).toBe(false);
  expect(asked.some((path) => /\/finance\/(contributions|entries|history)/.test(path))).toBe(false);
  expect(traffic.writes).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
  await expectPlainWords(page, 'phiếu tiền mặt của thành viên');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('cash-member-1280.png') });
});

test('before collection opens, the cash tab says so, reads no receipt, and leads the owner to the plan', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1, { state: 'APPROVED', version: 1 }));
  const { traffic } = await openCash(page, owner, server);
  await expect(panel(page).getByText('Chưa mở thu', { exact: true })).toBeVisible();
  await expect(panel(page)).toContainText('Dự toán đã duyệt nhưng chưa mở thu');
  expect(traffic.calls.some((call) => /cash-contributions|\/finance\/report/.test(call.path))).toBe(
    false,
  );
  await panel(page).getByRole('button', { name: 'Đến Kế hoạch & dự toán' }).click();
  await expect(page).toHaveURL(/\/events\/1\?tab=plan$/);
  await expect(page.getByRole('tab', { name: 'Kế hoạch & dự toán', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expectPlainWords(page, 'chưa mở thu tiền mặt');
});
