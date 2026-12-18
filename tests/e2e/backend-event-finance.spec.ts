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
import { expectDateTime, expectVietnameseTime } from '../support/date-time';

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
  settledById?: number | null;
  settledAt?: string | null;
  collectionClosesAt?: string | null;
  effectiveCollectionClosesAt?: string | null;
  items: Item[];
};
/** A bank campaign of the event, as the donation module lists it. */
type Campaign = {
  id: number;
  clanId: number;
  version: number;
  status: 'DRAFT' | 'OPEN' | 'CLOSED' | 'CANCELLED';
  name: string | null;
  currency: 'VND' | null;
  eventId: number | null;
};
/** A bank donation of the event as GET …/contributions shows it (BANK_DONATION). */
type BankRow = {
  id: number;
  campaignId: number;
  donorId: number;
  donorName: string;
  source: 'SEPAY_SANDBOX' | 'SEPAY' | 'OWNER_ATTESTED';
  state: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
  declaredAmount: number;
  confirmedAmount: number;
  refundedAmount: number;
  recordedById: number | null;
  recordedByName: string | null;
  recordedAt: string;
};
type EntryRow = {
  id: number;
  planId: number;
  kind: 'CASH_RECEIPT' | 'CASH_REFUND' | 'EXPENSE_PAYMENT' | 'EXPENSE_RETURN';
  method: 'CASH' | 'BANK_TRANSFER';
  source: 'OWNER_ATTESTED';
  amount: number;
  cashContributionId: number | null;
  expenseId: number | null;
  proofId: number;
  actorId: number;
  actorName: string;
  reference: string;
  reason: string;
  occurredAt: string;
  recordedAt: string;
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
type Expense = {
  id: number;
  version: number;
  planId: number;
  budgetItemId: number;
  description: string;
  payee: string;
  method: 'CASH' | 'BANK_TRANSFER';
  state: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'PAID';
  amount: number;
  returnedAmount: number;
  createdById: number;
  approvedById: number | null;
  paidById: number | null;
  approvedAt: string | null;
  paidAt: string | null;
  paymentReference: string | null;
  decisionReason: string | null;
};
type Proof = {
  id: number;
  purpose: 'CASH_RECEIPT' | 'CASH_REFUND' | 'EXPENSE_PAYMENT' | 'EXPENSE_RETURN';
  /** Exactly one of the two. */
  cashContributionId?: number;
  expenseId?: number;
  mime: string;
  sizeBytes: number;
  state: 'PENDING' | 'READY' | 'FAILED';
  /** The receipt or expense version the proof was reserved for. */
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
const expenseFields = [
  'expectedVersion',
  'budgetItemId',
  'description',
  'payee',
  'method',
  'amount',
];
const plainStep = ['expectedVersion', 'action', 'reason'];
const expenseActionFields: Record<string, string[]> = {
  SUBMIT: plainStep,
  APPROVE: plainStep,
  REJECT: plainStep,
  CANCEL: plainStep,
  RECORD_PAYMENT: [...plainStep, 'proofId', 'reference', 'occurredAt'],
  RECORD_RETURN: [...plainStep, 'proofId', 'amount', 'reference', 'occurredAt'],
};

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
    expenses: [] as Expense[],
    /** Confirmed bank donations of the event; the donation side itself is not part of this stub. */
    bankReceived: 0,
    /** Bank money held for refunds being handed back. */
    refundReserved: 0,
    /** Bank donations listed among the contributions (their totals stay in bankReceived). */
    bankRows: [] as BankRow[],
    /** Bank campaigns of the clan; CLOSE needs none of this event open. */
    campaigns: [] as Campaign[],
    /** SETTLE refuses before the event's end (BE compares with Vietnam time). */
    eventOver: true,
    /** Owner only: money entries of the books, and every command with its result. */
    entries: [] as EntryRow[],
    audits: [] as {
      id: number;
      actorId: number;
      actorName: string;
      operation: string;
      reason: string | null;
      result: unknown;
      recordedAt: string;
    }[],
    /** The report stored at settlement, answered from then on. */
    snapshot: null as unknown,
    /** The next report reads fail (500) this many times. */
    failReports: 0,
    /** The store refuses the next uploads (500) this many times. */
    failUploads: 0,
    /** The server files the next reserved proof under another purpose than the one asked. */
    wrongPurpose: false,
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
  /** The operation BE 858aeb0 records for a command (EventFinanceServiceImpl), for the history. */
  const operationOf = (call: Call, body: Record<string, unknown>) => {
    const path = call.path.slice(base.length);
    const id = /\/(\d+)(?:\/|$)/.exec(path)?.[1];
    if (path === '/plan')
      return call.method === 'POST' ? `CREATE_PLAN:3:${eventId}` : 'UPDATE_PLAN:501';
    if (path === '/plan/actions') return `PLAN_${String(body.action)}:501`;
    if (path.endsWith('/progress')) return `WORK_PROGRESS:${id}`;
    if (path === '/cash-contributions') return 'CREATE_CASH:501';
    if (path.startsWith('/cash-contributions/')) return `CASH_${String(body.action)}:${id}`;
    if (path === '/expenses') return 'CREATE_EXPENSE:501';
    if (call.method === 'PUT') return `UPDATE_EXPENSE:${id}`;
    return `EXPENSE_${String(body.action)}:${id}`;
  };
  /** Business time of the stand-in's writes, one minute apart. */
  let tick = 0;
  const stamp = () => `2026-10-22T11:${String(10 + tick++).padStart(2, '0')}:00.25`;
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
      const body = call.body as Record<string, unknown>;
      reply = apply(body);
      if (reply.status < 400) {
        seen.set(key, { op, raw, reply });
        const operation = operationOf(call, body);
        state.audits.push({
          id: state.audits.length + 1,
          actorId: rec.meta.user.id,
          actorName: rec.meta.user.fullName,
          operation,
          // Progress carries no reason of the owner's; the server notes one in English.
          reason: operation.startsWith('WORK_PROGRESS')
            ? 'Work progress updated'
            : ((body.reason ?? body.purpose ?? body.note ?? body.description ?? null) as
                string | null),
          result: reply.data,
          recordedAt: stamp(),
        });
      }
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
          if (!ownerView) return refuse(403, 'ACCESS_DENIED');
          if (!plan) return refuse(404, 'RESOURCE_NOT_FOUND');
          if (body.expectedVersion !== plan.version)
            return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
          const next = {
            APPROVE: ['DRAFT', 'APPROVED'],
            OPEN: ['APPROVED', 'FUNDRAISING'],
            CLOSE: ['FUNDRAISING', 'CLOSED'],
            SETTLE: ['CLOSED', 'SETTLED'],
          }[body.action as 'APPROVE' | 'OPEN' | 'CLOSE' | 'SETTLE'];
          if (!next || plan.state !== next[0]) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          // §9: no campaign of the event open to close; nothing left open to settle.
          const campaignOpen = state.campaigns.some(
            (row) => row.eventId === eventId && row.status === 'OPEN',
          );
          if (body.action === 'CLOSE' && campaignOpen)
            return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          if (
            body.action === 'SETTLE' &&
            (!state.eventOver ||
              campaignOpen ||
              state.cash.some((row) => row.state === 'PENDING') ||
              state.expenses.some((row) =>
                ['DRAFT', 'SUBMITTED', 'APPROVED'].includes(row.state),
              ) ||
              state.bankRows.some((row) => row.state === 'PENDING') ||
              state.refundReserved > 0)
          )
            return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          if (body.action === 'SETTLE') {
            // The server keeps this report as it was, and answers it from now on.
            state.snapshot = {
              ...currentReport(),
              state: 'SETTLED',
              reportedAt: '2026-11-04T10:00:00.5',
            };
            Object.assign(plan, {
              settledById: rec.meta.user.id,
              settledAt: '2026-11-04T10:00:00.5',
            });
          }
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
    cashContributionId: proof.cashContributionId ?? null,
    expenseId: proof.expenseId ?? null,
    mime: proof.mime,
    sizeBytes: proof.sizeBytes,
    state: proof.state,
    expiresAt: '2099-01-01T00:00:00Z',
  });
  const visible = (row?: Cash) => row && (ownerView || row.donorId === rec.meta.user.id);
  const newestFirst = (rows: Cash[]) => [...rows].sort((a, b) => b.id - a.id).map(view);
  /** A first page: 20 rows for the lists, 100 when settlement counts what is still open. */
  const listQuery = (call: Call) =>
    ['page=0&size=20', 'page=0&size=100'].includes(call.query.toString());
  const sizeOf = (call: Call) => Number(call.query.get('size'));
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
  // §8: approved expenses hold money, paid ones are spent, returns come back; sources apart.
  const sum = (rows: { value: number }[]) => rows.reduce((total, row) => total + row.value, 0);
  const expensesOf = (method: Expense['method'], status: Expense['state']) =>
    state.expenses.filter((row) => row.method === method && row.state === status);
  const source = (method: Expense['method']) => {
    const cash = method === 'CASH';
    const received = cash
      ? sum(
          state.cash
            .filter((row) => row.state === 'CONFIRMED')
            .map((row) => ({ value: row.amount })),
        )
      : state.bankReceived;
    const refunded = cash ? sum(state.cash.map((row) => ({ value: row.refundedAmount }))) : 0;
    const refundReserved = cash ? 0 : state.refundReserved;
    const paid = expensesOf(method, 'PAID');
    const spent = sum(paid.map((row) => ({ value: row.amount })));
    const returned = sum(paid.map((row) => ({ value: row.returnedAmount })));
    const expenseReserved = sum(
      expensesOf(method, 'APPROVED').map((row) => ({ value: row.amount })),
    );
    const balance = received - refunded - spent + returned;
    return {
      received,
      refunded,
      refundReserved,
      spent,
      returned,
      expenseReserved,
      allocationIn: 0,
      allocationOut: 0,
      balance,
      available: balance - refundReserved - expenseReserved,
    };
  };
  /** Net of returns, approved or paid: what an approval may not push past the item's budget. */
  const budgetUsed = (itemId: number, states: Expense['state'][]) =>
    sum(
      state.expenses
        .filter((row) => row.budgetItemId === itemId && states.includes(row.state))
        .map((row) => ({ value: row.amount - row.returnedAmount })),
    );
  handlers[`GET ${base}/report`] = (route) => {
    const plan = state.plan;
    if (!plan || (!ownerView && plan.state === 'DRAFT'))
      return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    if (state.failReports > 0) {
      state.failReports -= 1;
      return reply(route, 500, null);
    }
    return reply(
      route,
      200,
      plan.state === 'SETTLED' && state.snapshot ? state.snapshot : currentReport(),
    );
  };
  function currentReport() {
    const plan = state.plan!;
    const bank = source('BANK_TRANSFER');
    const cash = source('CASH');
    return {
      planId: 501,
      eventId,
      eventName: 'Giỗ cụ Lê Đình Thuận',
      environment: plan.environment,
      state: plan.state,
      budgetRevision: plan.budgetRevision,
      budgetTotal: plan.budgetTotal,
      bank,
      cash,
      totalReceived: bank.received + cash.received,
      totalRefunded: bank.refunded + cash.refunded,
      totalSpent: bank.spent + cash.spent,
      totalReturned: bank.returned + cash.returned,
      balance: bank.balance + cash.balance,
      available: bank.available + cash.available,
      budgetItems: plan.items.map((item) => {
        const used = budgetUsed(item.id, ['APPROVED', 'PAID']);
        const paidNet = budgetUsed(item.id, ['PAID']);
        return {
          id: item.id,
          name: item.name,
          workState: item.workState,
          plannedAmount: item.plannedAmount,
          actualExpense: paidNet,
          reservedExpense: used - paidNet,
          remainingBudget: item.plannedAmount - used,
        };
      }),
      reportedAt: '2026-10-22T10:19:30.5',
      basis: 'RECORDED_EVENT_FINANCE_NOT_BANK_BALANCE',
    };
  }
  // §8 books, the owner's alone (members are refused with 403, as the server does).
  const book = (route: Route, call: Call, rows: unknown[]) => {
    if (!ownerView) return reply(route, 403, null, 'ACCESS_DENIED');
    if (!state.plan || !listQuery(call)) return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    return reply(route, 200, paged(rows, sizeOf(call)));
  };
  handlers[`GET ${base}/contributions`] = (route, call) =>
    book(
      route,
      call,
      [
        ...state.bankRows.map((row) => ({
          resourceType: 'BANK_DONATION',
          method: 'BANK_TRANSFER',
          ...row,
        })),
        ...state.cash.map((row) => ({
          resourceType: 'CASH_CONTRIBUTION',
          id: row.id,
          campaignId: null,
          donorId: row.donorId,
          donorName: row.donorName,
          method: 'CASH',
          source: 'OWNER_ATTESTED',
          state: row.state,
          declaredAmount: row.amount,
          confirmedAmount: row.state === 'CONFIRMED' ? row.amount : 0,
          refundedAmount: row.refundedAmount,
          recordedById: row.recordedById,
          recordedByName: row.recordedByName,
          recordedAt: row.receivedAt,
        })),
      ].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
    );
  handlers[`GET ${base}/entries`] = (route, call) =>
    book(route, call, [...state.entries].reverse());
  handlers[`GET ${base}/history`] = (route, call) => book(route, call, [...state.audits].reverse());
  /** A movement of money in the books, written with the command that made it. */
  const enter = (
    entry: Omit<EntryRow, 'id' | 'planId' | 'source' | 'actorId' | 'actorName' | 'recordedAt'>,
  ) =>
    state.entries.push({
      id: state.entries.length + 1,
      planId: 501,
      source: 'OWNER_ATTESTED',
      actorId: rec.meta.user.id,
      actorName: rec.meta.user.fullName,
      recordedAt: stamp(),
      ...entry,
    });
  // Bank campaigns (donation module §6, §9): listed by status, closed with their version.
  const campaignView = (row: Campaign) => ({
    cancellationRules: null,
    supportContact: null,
    purpose: null,
    targetAmount: null,
    fundAccountVersionId: null,
    fundAccountVersion: null,
    opensAt: null,
    closesAt: null,
    openedAt: null,
    closedAt: null,
    cancelledAt: null,
    cancelReason: null,
    ...row,
  });
  handlers[`GET /clans/3/donation-campaigns?status=OPEN&page=0&size=100`] = (route) =>
    reply(
      route,
      200,
      paged(state.campaigns.filter((row) => row.status === 'OPEN').map(campaignView), 100),
    );
  for (let id = 9; id <= 12; id++)
    handlers[`POST /clans/3/donation-campaigns/${id}/close`] = (route, call) => {
      const row = state.campaigns.find((item) => item.id === id);
      const body = call.body as Record<string, unknown>;
      if (!ownerView) return reply(route, 403, null, 'ACCESS_DENIED');
      if (!row) return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
      if (!exactly(body, ['expectedVersion']))
        return reply(route, 400, null, 'INVALID_DONATION_REQUEST');
      if (body.expectedVersion !== row.version)
        return reply(route, 409, null, 'DONATION_VERSION_CONFLICT');
      if (row.status !== 'OPEN') return reply(route, 409, null, 'DONATION_STATE_CONFLICT');
      row.status = 'CLOSED';
      row.version += 1;
      // The close answer is redacted; the page reads the campaign again if it needs it.
      return reply(route, 200, {
        ...campaignView({ ...row, name: null, currency: null, eventId: null }),
        closedAt: '2026-11-04T10:00:00',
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
    // Exactly one target: a receipt for CASH_*, an expense for EXPENSE_*.
    const forExpense = String(body.purpose).startsWith('EXPENSE_');
    const target = forExpense ? 'expenseId' : 'cashContributionId';
    if (!exactly(body, ['expectedVersion', 'purpose', target, 'mime', 'sizeBytes']))
      return answer(400, null, 'INVALID_EVENT_FINANCE_REQUEST');
    if (state.storageDown) return answer(503, null, 'EVENT_FINANCE_STORAGE_UNAVAILABLE');
    const row = forExpense
      ? state.expenses.find((item) => item.id === body.expenseId)
      : state.cash.find((item) => item.id === body.cashContributionId);
    if (!row) return answer(404, null, 'RESOURCE_NOT_FOUND');
    if (body.expectedVersion !== row.version)
      return answer(409, null, 'EVENT_FINANCE_VERSION_CONFLICT');
    const asked = body.purpose as Proof['purpose'];
    // A proof filed under another purpose than asked (CASH_REFUND kept as CASH_RECEIPT…).
    const purpose: Proof['purpose'] = state.wrongPurpose
      ? (
          {
            CASH_RECEIPT: 'CASH_REFUND',
            CASH_REFUND: 'CASH_RECEIPT',
            EXPENSE_PAYMENT: 'EXPENSE_RETURN',
            EXPENSE_RETURN: 'EXPENSE_PAYMENT',
          } as const
        )[asked]
      : asked;
    state.wrongPurpose = false;
    const needed = {
      CASH_RECEIPT: 'PENDING',
      CASH_REFUND: 'CONFIRMED',
      EXPENSE_PAYMENT: 'APPROVED',
      EXPENSE_RETURN: 'PAID',
    }[asked];
    if (row.state !== needed) return answer(409, null, 'EVENT_FINANCE_STATE_CONFLICT');
    const proof: Proof = {
      id: 901 + state.proofs.length,
      purpose,
      ...(forExpense ? { expenseId: row.id } : { cashContributionId: row.id }),
      mime: body.mime as string,
      sizeBytes: body.sizeBytes as number,
      state: 'PENDING',
      target: row.version,
      uploaded: false,
      used: false,
    };
    state.proofs.push(proof);
    return answer(201, {
      // The answer names what was asked; only the command finds out it was filed otherwise.
      proof: proofView({ ...proof, purpose: asked }),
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
            enter({
              kind: 'CASH_RECEIPT',
              method: 'CASH',
              amount: row.amount,
              cashContributionId: id,
              expenseId: null,
              proofId: used.id,
              reference: row.receiptNumber,
              reason: body.reason as string,
              occurredAt: row.receivedAt,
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
            // A cash voucher number is the clan's once, receipts included (BE record()).
            if (usedReference('CASH', body.reference as string))
              return refuse(409, 'EVENT_FINANCE_COMMAND_CONFLICT');
            used.used = true;
            references.add(`CASH:${body.reference as string}`);
            row.refundedAmount += body.amount as number;
            enter({
              kind: 'CASH_REFUND',
              method: 'CASH',
              amount: body.amount as number,
              cashContributionId: id,
              expenseId: null,
              proofId: used.id,
              reference: body.reference as string,
              reason: body.reason as string,
              occurredAt: body.occurredAt as string,
            });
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
      const row = proof?.expenseId
        ? state.expenses.find((item) => item.id === proof.expenseId)
        : state.cash.find((item) => item.id === proof?.cashContributionId);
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
      // Expense evidence is the owner's alone (BE requireOwner); a receipt's is also its donor's.
      if (proof?.expenseId && !ownerView) return reply(route, 403, null, 'ACCESS_DENIED');
      const row = proof?.expenseId
        ? state.expenses.find((item) => item.id === proof.expenseId)
        : state.cash.find((item) => item.id === proof?.cashContributionId);
      if (!proof || !row || (!proof.expenseId && !visible(row as Cash)))
        return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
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
  // Khoản chi (§6): members see APPROVED and PAID only, without the owner's private details.
  const expenseView = (row: Expense) =>
    ownerView
      ? {
          ...row,
          source: 'OWNER_ATTESTED',
          proofIds: state.proofs
            .filter((proof) => proof.expenseId === row.id && proof.state === 'READY')
            .map((proof) => proof.id),
        }
      : {
          ...row,
          source: 'OWNER_ATTESTED',
          payee: null,
          paymentReference: null,
          decisionReason: null,
          proofIds: [],
        };
  const memberSees = (row: Expense) => row.state === 'APPROVED' || row.state === 'PAID';
  /** Voucher numbers already in the books of the clan, per method (cash receipts included). */
  const references = new Set<string>();
  const usedReference = (method: Expense['method'], reference: string) =>
    references.has(`${method}:${reference}`) ||
    (method === 'CASH' && state.cash.some((row) => row.receiptNumber === reference));
  handlers[`GET ${base}/expenses`] = (route, call) => {
    if (!state.plan || (!ownerView && state.plan.state === 'DRAFT') || !listQuery(call))
      return reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    const rows = state.expenses
      .filter((row) => ownerView || memberSees(row))
      .sort((a, b) => b.id - a.id)
      .map(expenseView);
    return reply(route, 200, paged(rows));
  };
  handlers[`POST ${base}/expenses`] = (route, call) =>
    command(
      route,
      call,
      'expense-create',
      (body) => exactly(body, expenseFields),
      (body) => {
        const plan = state.plan;
        if (!ownerView) return refuse(403, 'ACCESS_DENIED');
        if (!plan) return refuse(404, 'RESOURCE_NOT_FOUND');
        if (body.expectedVersion !== plan.version)
          return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
        if (plan.state !== 'FUNDRAISING' && plan.state !== 'CLOSED')
          return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
        if (!plan.items.some((item) => item.id === body.budgetItemId))
          return refuse(404, 'RESOURCE_NOT_FOUND');
        const row: Expense = {
          id: 701 + state.expenses.length,
          version: 0,
          planId: plan.id,
          budgetItemId: body.budgetItemId as number,
          description: body.description as string,
          payee: body.payee as string,
          method: body.method as Expense['method'],
          state: 'DRAFT',
          amount: body.amount as number,
          returnedAmount: 0,
          createdById: rec.meta.user.id,
          approvedById: null,
          paidById: null,
          approvedAt: null,
          paidAt: null,
          paymentReference: null,
          decisionReason: null,
        };
        state.expenses.push(row);
        plan.version += 1;
        return { ...ack('EXPENSE', row.id, 0, 'DRAFT'), status: 201 };
      },
      loseNext.delete('expense-create'),
    );
  for (let id = 701; id <= 720; id++) {
    const find = () => state.expenses.find((item) => item.id === id);
    handlers[`GET ${base}/expenses/${id}`] = (route) => {
      const row = find();
      return row && state.plan && (ownerView || memberSees(row))
        ? reply(route, 200, expenseView(row))
        : reply(route, 404, null, 'RESOURCE_NOT_FOUND');
    };
    handlers[`PUT ${base}/expenses/${id}`] = (route, call) =>
      command(
        route,
        call,
        `expense-update:${id}`,
        (body) => exactly(body, expenseFields),
        (body) => {
          const plan = state.plan;
          const row = find();
          if (!ownerView) return refuse(403, 'ACCESS_DENIED');
          if (!plan || !row) return refuse(404, 'RESOURCE_NOT_FOUND');
          if (plan.state === 'SETTLED') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          if (body.expectedVersion !== row.version)
            return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
          if (row.state !== 'DRAFT' && row.state !== 'REJECTED')
            return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          if (!plan.items.some((item) => item.id === body.budgetItemId))
            return refuse(404, 'RESOURCE_NOT_FOUND');
          Object.assign(row, {
            budgetItemId: body.budgetItemId,
            description: body.description,
            payee: body.payee,
            method: body.method,
            amount: body.amount,
            state: 'DRAFT',
          });
          row.version += 1;
          plan.version += 1;
          return ack('EXPENSE', id, row.version, row.state);
        },
        loseNext.delete('expense-update'),
      );
    handlers[`POST ${base}/expenses/${id}/actions`] = (route, call) =>
      command(
        route,
        call,
        `expense-action:${id}`,
        (body) =>
          exactly(body, expenseActionFields[(body as { action?: string }).action ?? ''] ?? []),
        (body) => {
          const plan = state.plan;
          const row = find();
          if (!ownerView) return refuse(403, 'ACCESS_DENIED');
          if (!plan || !row) return refuse(404, 'RESOURCE_NOT_FOUND');
          if (plan.state === 'SETTLED') return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
          if (body.expectedVersion !== row.version)
            return refuse(409, 'EVENT_FINANCE_VERSION_CONFLICT');
          const wrong = (...allowed: Expense['state'][]) => !allowed.includes(row.state);
          const ready = (purpose: Proof['purpose']) =>
            state.proofs.find(
              (proof) =>
                proof.id === body.proofId &&
                proof.state === 'READY' &&
                proof.purpose === purpose &&
                proof.expenseId === id &&
                proof.target === row.version &&
                !proof.used,
            );
          const reference = `${row.method}:${body.reference as string}`;
          switch (body.action) {
            case 'SUBMIT':
              if (wrong('DRAFT')) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
              row.state = 'SUBMITTED';
              break;
            case 'APPROVE': {
              if (wrong('SUBMITTED')) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
              const item = plan.items.find((entry) => entry.id === row.budgetItemId)!;
              if (budgetUsed(item.id, ['APPROVED', 'PAID']) + row.amount > item.plannedAmount)
                return refuse(409, 'EVENT_FINANCE_BUDGET_EXCEEDED');
              if (source(row.method).available < row.amount)
                return refuse(409, 'EVENT_FINANCE_INSUFFICIENT_FUNDS');
              Object.assign(row, {
                state: 'APPROVED',
                approvedById: rec.meta.user.id,
                approvedAt: '2026-10-22T10:18:30.123456',
                decisionReason: body.reason,
              });
              break;
            }
            case 'REJECT':
              if (wrong('SUBMITTED')) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
              Object.assign(row, { state: 'REJECTED', decisionReason: body.reason });
              break;
            case 'CANCEL':
              if (wrong('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'))
                return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
              Object.assign(row, { state: 'CANCELLED', decisionReason: body.reason });
              break;
            case 'RECORD_PAYMENT': {
              if (wrong('APPROVED')) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
              const proof = ready('EXPENSE_PAYMENT');
              if (!proof) return refuse(409, 'EVENT_FINANCE_PROOF_REQUIRED');
              if (usedReference(row.method, body.reference as string))
                return refuse(409, 'EVENT_FINANCE_COMMAND_CONFLICT');
              proof.used = true;
              references.add(reference);
              Object.assign(row, {
                state: 'PAID',
                paidById: rec.meta.user.id,
                paidAt: body.occurredAt,
                paymentReference: body.reference,
              });
              enter({
                kind: 'EXPENSE_PAYMENT',
                method: row.method,
                amount: row.amount,
                cashContributionId: null,
                expenseId: id,
                proofId: proof.id,
                reference: body.reference as string,
                reason: body.reason as string,
                occurredAt: body.occurredAt as string,
              });
              break;
            }
            case 'RECORD_RETURN': {
              if (wrong('PAID')) return refuse(409, 'EVENT_FINANCE_STATE_CONFLICT');
              if (
                (body.amount as number) > row.amount - row.returnedAmount ||
                (body.occurredAt as string) < row.paidAt!
              )
                return refuse(409, 'EVENT_FINANCE_INSUFFICIENT_FUNDS');
              const proof = ready('EXPENSE_RETURN');
              if (!proof) return refuse(409, 'EVENT_FINANCE_PROOF_REQUIRED');
              if (usedReference(row.method, body.reference as string))
                return refuse(409, 'EVENT_FINANCE_COMMAND_CONFLICT');
              proof.used = true;
              references.add(reference);
              row.returnedAmount += body.amount as number;
              enter({
                kind: 'EXPENSE_RETURN',
                method: row.method,
                amount: body.amount as number,
                cashContributionId: null,
                expenseId: id,
                proofId: proof.id,
                reference: body.reference as string,
                reason: body.reason as string,
                occurredAt: body.occurredAt as string,
              });
              break;
            }
            default:
              return refuse(400, 'INVALID_EVENT_FINANCE_REQUEST');
          }
          row.version += 1;
          plan.version += 1;
          return ack('EXPENSE', id, row.version, row.state);
        },
        loseNext.delete('expense-action'),
      );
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
    if (request.method() === 'PUT' && server.state.failUploads > 0) {
      server.state.failUploads -= 1;
      return route.fulfill({ status: 500, body: '' });
    }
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

test('the owner adds to an approved budget and can schedule or close collection from the report', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-11-01T03:00:00Z'));
  const initial = approvedPlan(1);
  const server = planServer(owner, 1, initial);
  const base = '/clans/3/events/1/finance/plan';
  const cutoff = '2026-11-02T12:00:00';
  const traffic = await serve(page, owner, {
    ...server.handlers,
    ...ownerReads,
    [`PATCH ${base}/budget`]: async (route, call) => {
      expect(call.body).toEqual({
        expectedVersion: 4,
        reason: 'Điều chỉnh theo giá thực tế',
        items: [
          { id: 611, quantity: 2, unitCost: 600000 },
          { id: 612, quantity: 1, unitCost: 250000 },
        ],
        newItems: [{ name: 'Nước uống', quantity: 2, unitCost: 10000 }],
      });
      expect(call.headers['idempotency-key']).toMatch(keyPattern);
      server.state.plan = {
        ...initial,
        version: 5,
        budgetRevision: 3,
        budgetTotal: 1470000,
        items: [
          { ...initial.items[0], unitCost: 600000, plannedAmount: 1200000 },
          initial.items[1],
          {
            ...initial.items[1],
            id: 613,
            position: 2,
            name: 'Nước uống',
            quantity: 2,
            unitCost: 10000,
            plannedAmount: 20000,
          },
        ],
      };
      await route.fulfill({
        json: envelope(200, {
          resourceType: 'PLAN',
          resourceId: 501,
          resultVersion: 5,
          state: 'FUNDRAISING',
        }),
      });
    },
    [`PATCH ${base}/collection-deadline`]: async (route, call) => {
      expect(call.body).toEqual({
        expectedVersion: 5,
        reason: 'Chốt tiền trước buổi giỗ',
        closesAt: cutoff,
      });
      expect(call.headers['idempotency-key']).toMatch(keyPattern);
      server.state.plan = {
        ...server.state.plan!,
        version: 6,
        collectionClosesAt: cutoff,
        effectiveCollectionClosesAt: cutoff,
      };
      await route.fulfill({
        json: envelope(200, {
          resourceType: 'PLAN',
          resourceId: 501,
          resultVersion: 6,
          state: 'FUNDRAISING',
        }),
      });
    },
  });
  await signIn(page, owner);
  await go(page, '/events/1?tab=plan');
  const adjustments = page.locator('.finance-plan-adjustments');
  await adjustments.getByRole('button', { name: 'Điều chỉnh dự toán' }).click();
  await adjustments.getByLabel('Đơn giá: Mâm cỗ').fill('600000');
  await adjustments.getByRole('button', { name: 'Thêm hạng mục', exact: true }).click();
  await adjustments.getByLabel('Tên hạng mục mới 1').fill('Nước uống');
  await adjustments.getByLabel('Số lượng hạng mục mới 1').fill('2');
  await adjustments.getByLabel('Đơn giá hạng mục mới 1').fill('10000');
  await adjustments.getByLabel('Lý do', { exact: true }).fill('Điều chỉnh theo giá thực tế');
  await adjustments.getByRole('button', { name: 'Lưu phiên bản mới' }).click();
  await expect(page.getByText('Đã lưu phiên bản dự toán mới.')).toBeVisible();
  await expect(page.getByText('Nước uống', { exact: true })).toBeVisible();
  await expect(adjustments.getByRole('button', { name: 'Đặt hạn đóng thu' })).toBeVisible();
  await page.getByRole('tab', { name: 'Báo cáo', exact: true }).click();
  const settlement = page.locator('.finance-settle');
  const schedule = settlement.locator('.finance-plan-adjustments');
  const close = settlement.getByRole('button', { name: 'Đóng thu', exact: true });
  await expect(close).toBeEnabled();
  await schedule.getByRole('button', { name: 'Hẹn giờ đóng thu' }).click();
  const [cutoffDate, cutoffTime] = cutoff.split('T');
  const [year, month, day] = cutoffDate!.split('-');
  await schedule.getByLabel('Lý do', { exact: true }).fill('Chốt tiền trước buổi giỗ');
  await schedule.getByLabel('Ngày giờ đóng thu (giờ Việt Nam): ngày').fill(day!);
  await schedule.getByRole('button', { name: 'Lưu hạn đóng thu' }).click();
  await expect(schedule.getByText('Nhập đủ ngày, tháng và năm (dd/mm/yyyy).')).toBeVisible();
  expect(traffic.writes.map((call) => call.path)).toEqual([`${base}/budget`]);
  await schedule.getByLabel('Ngày giờ đóng thu (giờ Việt Nam): tháng').fill(month!);
  await schedule.getByLabel('Ngày giờ đóng thu (giờ Việt Nam): năm').fill(year!);
  await schedule.getByLabel('Ngày giờ đóng thu (giờ Việt Nam): giờ').fill(cutoffTime!);
  await schedule.getByRole('button', { name: 'Lưu hạn đóng thu' }).click();
  await expect(page.getByText('Đã lưu hạn đóng thu.')).toBeVisible();
  await expect(schedule).toContainText('02/11/2026');
  await expect(close).toBeEnabled();
  expect(traffic.writes.map((call) => call.path)).toEqual([
    `${base}/budget`,
    `${base}/collection-deadline`,
  ]);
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
  // The timeline on the information tab reads the plan as the server holds it: none yet.
  const timeline = page.getByRole('region', { name: 'Mốc thời gian sự kiện' });
  await expect(timeline).toContainText('Chờ mở thu');
  await expect(timeline.getByRole('button', { name: 'Lập kế hoạch & thu chi' })).toBeVisible();
  expect(server.state.reads).toBeGreaterThan(0);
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
  // Collection supports both cash and bank transfers; internal environment is resolved automatically.
  await expect(page.locator('.finance-collection-methods')).toContainText('Tiền mặt');
  await expect(page.locator('.finance-collection-methods')).toContainText('Chuyển khoản');
  await expect(page.getByRole('radio', { name: 'Kiểm thử', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Lưu dự toán nháp', exact: true }).click();
  await expect(page.getByText('Nhập tên hạng mục.', { exact: true })).toBeVisible();
  expect(server.sent).toHaveLength(0);
  await page.getByLabel('Tên hạng mục 1', { exact: true }).fill('Mâm cỗ');
  await page.getByLabel('Mô tả hạng mục 1', { exact: true }).fill('Chuẩn bị bữa ăn');
  // V6-7: a minus sign is refused out loud, not silently dropped; amounts group as they are typed.
  const quantity = page.getByLabel('Số lượng hạng mục 1', { exact: true });
  await quantity.fill('-5');
  await expect(quantity).toHaveValue('-5');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Số lượng phải lớn hơn 0.' }),
  ).toBeVisible();
  await quantity.fill('2');
  await expect(page.getByText('Số lượng phải lớn hơn 0.')).toHaveCount(0);
  const unitCost = page.getByLabel('Đơn giá hạng mục 1', { exact: true });
  await unitCost.pressSequentially('99999999999');
  await expect(unitCost).toHaveValue('99.999.999.999');
  await unitCost.fill('500.000');
  await expect(unitCost).toHaveValue('500.000');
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
  // N6-5: approving a plan you drafted yourself is said plainly before and after.
  await expect(approve.getByRole('note')).toContainText('tự duyệt dự toán do chính bạn lập');
  await approve.getByRole('button', { name: 'Duyệt dự toán', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(page.getByText(/Đã duyệt dự toán\./)).toBeVisible();
  await expect(page.locator('.finance-facts')).toContainText('Chính người lập dự toán');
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

test('opened straight on its information tab, the event timeline follows the plan the server holds', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1));
  server.state.failReads = true;
  const traffic = await serve(page, owner, { ...ownerReads, ...server.handlers });
  await signIn(page, owner);
  await go(page, '/events/1');
  const timeline = page.getByRole('region', { name: 'Mốc thời gian sự kiện' });
  // An unread plan is never shown as a collection still waiting to open: it says so and retries.
  await expect(panel(page).getByText('Chưa tải được mốc thời gian của sự kiện')).toBeVisible();
  await expect(timeline).toHaveCount(0);
  server.state.failReads = false;
  await panel(page).getByRole('button', { name: 'Thử lại', exact: true }).click();
  const steps = timeline.locator('.event-timeline-step');
  await expect(steps.nth(0)).toContainText('2 hạng mục đã duyệt');
  await expect(steps.nth(1)).toContainText('Đang mở thu');
  await expect(steps.nth(1)).toContainText('Đang nhận đóng góp');
  await expect(timeline).not.toContainText('Chờ mở thu');
  await expect(timeline.getByRole('button', { name: 'Xem kế hoạch & dự toán' })).toBeVisible();
  await expectNoSideScroll(page);
  expect(traffic.writes).toEqual([]);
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
  const receiptNumber = form.getByLabel('Số phiếu thu *');
  await expect(receiptNumber).toHaveValue(/^PT-20261022-[A-F0-9]{12}$/);
  const firstSuggestion = await receiptNumber.inputValue();
  await receiptNumber.clear();
  // N6-4: only accounts can be picked, so the form says what to do for an elder without one.
  await expect(form.getByText(/Người nộp chưa có tài khoản/)).toBeVisible();
  await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await expect(form.getByText('Chọn người đóng góp.', { exact: true })).toBeVisible();
  await expect(form.getByText('Nhập số phiếu thu.', { exact: true })).toBeVisible();
  expect(server.sent).toHaveLength(0);
  await form.getByLabel('Người đóng góp *').selectOption(String(member.meta.user.id));
  await form.getByLabel('Người nhận tiền *').selectOption(String(coordinator.userId));
  await receiptNumber.fill('PT-20261022-001');
  const amount = form.getByLabel('Số tiền (đồng) *');
  await amount.fill('-200000');
  await expect(amount).toHaveValue('-200.000');
  await expect(
    form.getByRole('alert').filter({ hasText: 'Số tiền phải lớn hơn 0.' }),
  ).toBeVisible();
  // Round 7 (P0-3): letters and a decimal part are refused out loud, never read as a bigger
  // amount; a zero decimal part pasted from a spreadsheet is whole đồng, not ×100.
  await amount.fill('500k');
  await expect(amount).toHaveValue('500k');
  await expect(
    form.getByRole('alert').filter({
      hasText: 'Số tiền chỉ gồm chữ số, ví dụ 1500000 (không viết k, tr hay triệu).',
    }),
  ).toBeVisible();
  await amount.fill('500.000,50');
  await expect(
    form.getByRole('alert').filter({ hasText: 'Số tiền tính theo đồng, không có phần lẻ.' }),
  ).toBeVisible();
  // A pasted dot before the last two digits is a decimal point, while Backspace at the end of
  // a grouped amount only takes one digit away.
  await amount.fill('1.500.000.00');
  await expect(amount).toHaveValue('1.500.000,00');
  await amount.fill('5.000.000');
  await amount.press('End');
  await amount.press('Backspace');
  await expect(amount).toHaveValue('500.000');
  await amount.fill('500.000,00');
  await expect(amount).toHaveValue('500.000,00');
  await expect(form.locator('.money-input-suffix')).toHaveText('đ');
  await expect(form.getByText(/phải lớn hơn 0|phần lẻ|chỉ gồm chữ số/)).toHaveCount(0);
  // The time defaults to now on the Vietnam clock (the test clock is 22/10/2026 10:19), shown
  // as dd/mm/yyyy and 24 giờ (P1-10); 10:19 stays as it is between the quarter hours.
  await expectDateTime(form, 'Ngày giờ nhận tiền (giờ Việt Nam)', '2026-10-22T10:19');
  await expectVietnameseTime(form.getByLabel('Ngày giờ nhận tiền (giờ Việt Nam): giờ'));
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
  await expect(refund.getByLabel('Số tiền hoàn (đồng) *')).toHaveValue('500.000');
  await refund.getByLabel('Số tiền hoàn (đồng) *').fill('600000');
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await expect(refund.getByText('Tối đa 500.000 đ, phần chưa hoàn của phiếu.')).toBeVisible();
  await refund.getByLabel('Số tiền hoàn (đồng) *').fill('100000');
  await expect(refund.getByLabel('Số chứng từ hoàn tiền *')).toHaveValue(
    /^PH-20261022-[A-F0-9]{12}$/,
  );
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
  await expect(receiptNumber).toHaveValue(/^PT-20261022-[A-F0-9]{12}$/);
  const secondSuggestion = await receiptNumber.inputValue();
  expect(secondSuggestion).not.toBe(firstSuggestion);
  await form.getByLabel('Số tiền (đồng) *').fill('200000');
  await form.getByLabel('Ghi chú *').fill('Chủ họ tự nộp');
  await form.getByRole('button', { name: 'Ghi phiếu thu', exact: true }).click();
  await expect(page.getByText(`Đã ghi phiếu ${secondSuggestion}`, { exact: false })).toBeVisible();
  // The plan version after three cash commands, read again after each one.
  expect(server.sent[3]!.body).toMatchObject({
    expectedVersion: 7,
    receiptNumber: secondSuggestion,
  });
  await detail.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  const reject = page.getByRole('dialog', { name: 'Từ chối phiếu thu?' });
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject.getByText('Nhập lý do từ chối.', { exact: true })).toBeVisible();
  await reject.getByLabel('Lý do từ chối *').fill('Phiếu ghi nhầm số tiền');
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject).toBeHidden();
  await expect(
    page.getByText(`Đã từ chối phiếu ${secondSuggestion}. Phiếu không được cộng vào số đã thu.`),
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

// Khoản chi (part 3 of event finance, tài liệu 15 mục 6 và 7).
const spend = (id: number, overrides: Partial<Expense> = {}): Expense => ({
  id,
  version: 0,
  planId: 501,
  budgetItemId: 612,
  description: `Khoản chi số ${id - 700}`,
  payee: 'Cửa hàng hoa Bình Minh',
  method: 'CASH',
  state: 'DRAFT',
  amount: 100_000,
  returnedAmount: 0,
  createdById: owner.meta.user.id,
  approvedById: null,
  paidById: null,
  approvedAt: null,
  paidAt: null,
  paymentReference: null,
  decisionReason: null,
  ...overrides,
});
const approvedBy = {
  approvedById: owner.meta.user.id,
  approvedAt: '2026-10-21T10:00:00.25',
  decisionReason: 'Duyệt chi theo dự toán',
};
/** Cash already confirmed for the event, so an approval has money of that source to hold. */
const cashOnHand = (amount: number) =>
  waiting(801, {
    state: 'CONFIRMED',
    version: 1,
    amount,
    confirmedById: owner.meta.user.id,
    confirmedAt: '2026-10-21T09:00:00',
  });
const spendFact = (page: Page, label: string) =>
  page.locator('.finance-expense .finance-facts > div').filter({ hasText: label }).locator('dd');

async function openExpenses(page: Page, rec: Recording, server: ReturnType<typeof planServer>) {
  const uploads = await serveStorage(page, server);
  const traffic = await serve(page, rec, server.handlers);
  await signIn(page, rec);
  await go(page, '/events/1?tab=expenses');
  return { traffic, uploads };
}

test('the owner writes an expense against the budget, approves it, pays it with evidence and records a return', async ({
  page,
}, testInfo) => {
  const server = planServer(owner, 1, approvedPlan(1));
  server.state.cash.push(cashOnHand(500_000));
  const { traffic, uploads } = await openExpenses(page, owner, server);
  await expect(page.getByRole('tab', { name: 'Khoản chi', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel(page).getByText('Chưa có khoản chi nào', { exact: true })).toBeVisible();
  await expect(spendFact(page, 'Đã chi')).toHaveText('0 đ');
  await expect(spendFact(page, 'Đang giữ')).toHaveText('0 đ');
  const sources = page.locator('.finance-expense-source');
  await expect(sources).toHaveText(['Tiền mặt 500.000 đ', 'Chuyển khoản 0 đ']);
  // Money on hand is green; an empty source is neither enough nor short.
  await expect(sources.first()).toHaveClass(/is-sufficient/);
  await expect(sources.last()).not.toHaveClass(/is-(sufficient|shortfall)/);

  // A draft against one budget item; the server totals only advise, the approval decides.
  await page.getByRole('button', { name: 'Ghi khoản chi', exact: true }).click();
  const form = page.locator('.finance-expense-form');
  await form.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  for (const text of [
    'Chọn hạng mục dự toán của khoản chi.',
    'Nhập nội dung chi.',
    'Nhập người nhận tiền.',
    'Chọn chi bằng tiền mặt hay chuyển khoản.',
  ])
    await expect(form.getByText(text, { exact: true })).toBeVisible();
  expect(server.sent).toHaveLength(0);
  await form.getByLabel('Hạng mục dự toán *').selectOption('612');
  await expect(
    form.getByText('Còn 250.000 đ chưa dùng (đã chi 0 đ, đang giữ 0 đ).', { exact: true }),
  ).toBeVisible();
  await form.getByLabel('Số tiền (đồng) *').fill('300000');
  await form.getByLabel('Tiền mặt', { exact: true }).check();
  await expect(form.getByText('Tiền mặt có thể chi: 500.000 đ.', { exact: true })).toBeVisible();
  await expect(form.locator('.finance-expense-advice')).toContainText(
    'vượt phần dự toán còn lại của hạng mục (250.000 đ)',
  );
  // Round 7, P1-2: going over needs a budget change, never a smaller amount than was spent.
  await expect(form.locator('.finance-expense-advice')).toContainText(
    'chọn Điều chỉnh dự toán trong tab Kế hoạch & dự toán',
  );
  await form.getByLabel('Số tiền (đồng) *').fill('200.000');
  await expect(form.getByLabel('Số tiền (đồng) *')).toHaveValue('200.000');
  await expect(form.locator('.finance-expense-advice')).toHaveCount(0);
  await form.getByLabel('Nội dung chi *').fill('Mua hương hoa,\nnến cho lễ giỗ');
  await expect(form.getByLabel('Nội dung chi *')).toHaveValue('Mua hương hoa, nến cho lễ giỗ');
  await form.getByLabel('Người nhận tiền *').fill('Cửa hàng hoa Bình Minh');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('expense-form-1280.png') });
  await form.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(
    page.getByText(/Đã lưu bản nháp khoản chi “Mua hương hoa, nến cho lễ giỗ”: chưa giữ tiền/),
  ).toBeVisible();
  expect(server.sent[0]).toMatchObject({
    method: 'POST',
    path: '/clans/3/events/1/finance/expenses',
    type: expect.stringContaining('application/json'),
  });
  expect(server.sent[0]!.body).toEqual({
    expectedVersion: 4,
    budgetItemId: 612,
    description: 'Mua hương hoa, nến cho lễ giỗ',
    payee: 'Cửa hàng hoa Bình Minh',
    method: 'CASH',
    amount: 200000,
  });
  const detail = page.locator('.finance-cash-detail');
  await expect(
    detail.getByRole('heading', { name: 'Mua hương hoa, nến cho lễ giỗ' }),
  ).toBeVisible();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Bản nháp');

  // Corrected while a draft (its own version), then submitted: nothing is held yet.
  await detail.getByRole('button', { name: 'Sửa', exact: true }).click();
  await expect(form.getByLabel('Số tiền (đồng) *')).toHaveValue('200.000');
  await form.getByLabel('Người nhận tiền *').fill('Cửa hàng hoa Bình Minh, chợ Đồng Xuân');
  await form.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByText(/Đã lưu khoản chi “Mua hương hoa, nến cho lễ giỗ”/)).toBeVisible();
  expect(server.sent[1]).toMatchObject({
    method: 'PUT',
    path: '/clans/3/events/1/finance/expenses/701',
  });
  expect(server.sent[1]!.body).toEqual({
    expectedVersion: 0,
    budgetItemId: 612,
    description: 'Mua hương hoa, nến cho lễ giỗ',
    payee: 'Cửa hàng hoa Bình Minh, chợ Đồng Xuân',
    method: 'CASH',
    amount: 200000,
  });
  await detail.getByRole('button', { name: 'Trình duyệt', exact: true }).click();
  const submit = page.getByRole('dialog', { name: 'Trình duyệt khoản chi?' });
  await submit.getByRole('button', { name: 'Trình duyệt', exact: true }).click();
  await expect(submit).toBeHidden();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Chờ duyệt');
  expect(server.sent[2]!.body).toEqual({
    expectedVersion: 1,
    action: 'SUBMIT',
    reason: 'Trình duyệt theo dự toán',
  });
  await expect(spendFact(page, 'Đang giữ')).toHaveText('0 đ');

  // The approval holds the money of the expense's source; it is not spent yet.
  await detail.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  const approve = page.getByRole('dialog', { name: 'Duyệt khoản chi?' });
  await expect(approve).toContainText(
    'Hạng mục “Hương hoa” còn 250.000 đ chưa dùng; tiền mặt có thể chi 500.000 đ.',
  );
  await approve.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(
    page.getByText(
      'Đã duyệt khoản chi “Mua hương hoa, nến cho lễ giỗ”: 200.000 đ được giữ lại, chưa tính là đã chi.',
    ),
  ).toBeVisible();
  expect(server.sent[3]!.body).toEqual({
    expectedVersion: 2,
    action: 'APPROVE',
    reason: 'Duyệt chi theo dự toán',
  });
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã duyệt, chờ chi');
  await expect(spendFact(page, 'Đang giữ')).toHaveText('200.000 đ');
  await expect(spendFact(page, 'Đã chi')).toHaveText('0 đ');
  await expect(sources.first()).toHaveText('Tiền mặt 300.000 đ');

  // The payment needs evidence: reserve → storage → finalize → RECORD_PAYMENT; then it is spent.
  await detail.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  const pay = page.getByRole('dialog', { name: 'Ghi nhận đã chi?' });
  await expect(pay).toContainText('không phải lệnh chuyển tiền');
  const paymentCode = pay.getByLabel('Số chứng từ chi *');
  await expect(paymentCode).toHaveValue(/^PC-20261022-[A-F0-9]{12}$/);
  await paymentCode.clear();
  await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await expect(pay.getByText('Nhập số chứng từ chi.', { exact: true })).toBeVisible();
  await expect(pay.getByText('Chọn ảnh hoặc tệp PDF làm minh chứng.')).toBeVisible();
  expect(server.proofCalls).toHaveLength(0);
  await expectDateTime(pay, 'Ngày giờ chi (giờ Việt Nam)', '2026-10-22T10:19');
  await paymentCode.fill('PC-20261022-001');
  await pay.getByLabel('Minh chứng đã chi *').setInputFiles(proofFile('hoa-don.png'));
  await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await expect(pay).toBeHidden();
  await expect(
    page.getByText('Đã ghi nhận đã chi 200.000 đ cho khoản chi “Mua hương hoa, nến cho lễ giỗ”.'),
  ).toBeVisible();
  expect(server.proofCalls.map((call) => [call.path, call.status, call.key])).toEqual([
    ['/clans/3/events/1/finance/proof-uploads', 201, undefined],
    ['/clans/3/events/1/finance/proof-uploads/901/finalize', 200, undefined],
  ]);
  expect(server.proofCalls[0]!.body).toEqual({
    expectedVersion: 3,
    purpose: 'EXPENSE_PAYMENT',
    expenseId: 701,
    mime: 'image/png',
    sizeBytes: png.length,
  });
  expect(server.proofCalls[1]!.body).toEqual({ expectedVersion: 3 });
  // The file went straight to storage, as raw bytes, without the app's sign-in.
  expect(
    uploads.map((call) => [
      call.method,
      call.size,
      call.headers['content-type'],
      call.headers.authorization,
    ]),
  ).toEqual([['PUT', png.length, 'image/png', undefined]]);
  expect(server.sent[4]!.body).toEqual({
    expectedVersion: 3,
    action: 'RECORD_PAYMENT',
    reason: 'Đã thanh toán theo hóa đơn',
    proofId: 901,
    reference: 'PC-20261022-001',
    occurredAt: '2026-10-22T10:19:00',
  });
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã chi');
  await expect(spendFact(page, 'Đã chi')).toHaveText('200.000 đ');
  await expect(spendFact(page, 'Đang giữ')).toHaveText('0 đ');
  await expect(sources.first()).toHaveText('Tiền mặt 300.000 đ');
  const facts = detail.locator('.finance-cash-facts');
  for (const [label, value] of [
    ['Người nhận tiền', 'Cửa hàng hoa Bình Minh, chợ Đồng Xuân'],
    ['Hạng mục', 'Hương hoa'],
    ['Ngày chi', '22/10/2026 · 10:19'],
    ['Số chứng từ chi', 'PC-20261022-001'],
    ['Ghi chú khi duyệt', 'Duyệt chi theo dự toán'],
  ])
    await expect(facts.locator('div').filter({ hasText: label }).locator('dd')).toHaveText(value);
  await detail.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
  await expect(
    detail.getByRole('img', {
      name: 'Minh chứng 1 của khoản chi “Mua hương hoa, nến cho lễ giỗ”',
    }),
  ).toBeVisible();
  expect(uploads[1]).toMatchObject({ method: 'GET' });
  expect(uploads[1]!.headers.authorization).toBeUndefined();
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('expense-paid-1280.png') });

  // Money handed back: a new proof, no more than is still out; the expense stays paid.
  await detail.getByRole('button', { name: 'Ghi nhận thu hồi', exact: true }).click();
  const back = page.getByRole('dialog', { name: 'Ghi nhận thu hồi tiền chi?' });
  await expect(back).toContainText('không phải lệnh chuyển tiền');
  await expect(back.getByLabel('Số tiền thu hồi (đồng) *')).toHaveValue('200.000');
  await back.getByLabel('Số tiền thu hồi (đồng) *').fill('250000');
  await back.getByRole('button', { name: 'Ghi nhận thu hồi', exact: true }).click();
  await expect(back.getByText('Tối đa 200.000 đ, phần chưa thu hồi của khoản chi.')).toBeVisible();
  await back.getByLabel('Số tiền thu hồi (đồng) *').fill('50000');
  await expect(back.getByLabel('Số chứng từ thu hồi *')).toHaveValue(/^TH-20261022-[A-F0-9]{12}$/);
  await back.getByLabel('Số chứng từ thu hồi *').fill('TH-20261022-001');
  await back.getByLabel('Minh chứng đã nhận lại tiền *').setInputFiles(proofFile('bien-nhan.png'));
  await back.getByRole('button', { name: 'Ghi nhận thu hồi', exact: true }).click();
  await expect(back).toBeHidden();
  await expect(
    page.getByText('Đã ghi nhận thu hồi 50.000 đ của khoản chi “Mua hương hoa, nến cho lễ giỗ”.'),
  ).toBeVisible();
  expect(server.proofCalls[2]!.body).toMatchObject({
    expectedVersion: 4,
    purpose: 'EXPENSE_RETURN',
    expenseId: 701,
  });
  expect(server.sent[5]!.body).toEqual({
    expectedVersion: 4,
    action: 'RECORD_RETURN',
    reason: 'Nhận lại tiền chi thừa',
    proofId: 902,
    amount: 50000,
    reference: 'TH-20261022-001',
    occurredAt: '2026-10-22T10:19:00',
  });
  await expect(spendFact(page, 'Đã chi')).toContainText('200.000 đ');
  await expect(page.locator('.finance-expense-sub')).toHaveText('đã thu hồi 50.000 đ');
  await expect(sources.first()).toHaveText('Tiền mặt 350.000 đ');
  await expect(facts.locator('div').filter({ hasText: 'Đã thu hồi' }).locator('dd')).toHaveText(
    '50.000 đ · còn 150.000 đ',
  );
  await expect(detail.getByRole('button', { name: /Xem minh chứng/ })).toHaveCount(2);

  await detail.getByRole('button', { name: 'Danh sách khoản chi' }).click();
  const rows = page.locator('.finance-expense-table tbody tr');
  await expect(rows).toHaveCount(1);
  for (const text of [
    'Mua hương hoa, nến cho lễ giỗ',
    'Hương hoa',
    'Cửa hàng hoa Bình Minh, chợ Đồng Xuân',
    'Tiền mặt',
    '22/10/2026',
    '200.000 đ',
    'đã thu hồi 50.000 đ',
    'Đã chi',
  ])
    await expect(rows.first()).toContainText(text);
  // Six actions, six keys; only commands carry one.
  const keys = server.sent.map((item) => item.key);
  expect(keys.every((key) => keyPattern.test(key))).toBe(true);
  expect(new Set(keys).size).toBe(6);
  expect(traffic.unauthorized).toEqual([]);
  expect(traffic.misses).toEqual([]);
  await expectPlainWords(page, 'khoản chi của chủ họ');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('expense-owner-1280.png') });
});

test('an approval over the budget or the money of its source says why; a rejected expense is corrected and a held one cancelled', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1));
  server.state.cash.push(cashOnHand(1_000_000));
  server.state.expenses.push(
    spend(701, {
      state: 'SUBMITTED',
      version: 1,
      description: 'Mua hương hoa loại lớn',
      amount: 300_000,
    }),
    spend(702, {
      state: 'SUBMITTED',
      version: 1,
      budgetItemId: 611,
      description: 'Đặt cỗ trả bằng chuyển khoản',
      payee: 'Nhà hàng Hồng Phát',
      method: 'BANK_TRANSFER',
      amount: 700_000,
    }),
    spend(703, {
      state: 'APPROVED',
      version: 2,
      budgetItemId: 611,
      description: 'Đặt cọc mâm cỗ',
      payee: 'Nhà hàng Hồng Phát',
      amount: 200_000,
      ...approvedBy,
    }),
  );
  const { traffic } = await openExpenses(page, owner, server);
  await expect(spendFact(page, 'Đang giữ')).toHaveText('200.000 đ');
  await expect(page.locator('.finance-expense-source')).toHaveText([
    'Tiền mặt 800.000 đ',
    'Chuyển khoản 0 đ',
  ]);
  const detail = page.locator('.finance-cash-detail');
  const refusal = panel(page).getByRole('alert');

  // Over the item's budget: refused with the server's reason; the expense still waits.
  await page
    .getByRole('button', { name: 'Xem khoản chi Mua hương hoa loại lớn', exact: true })
    .click();
  await detail.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  const approve = page.getByRole('dialog', { name: 'Duyệt khoản chi?' });
  await expect(approve).toContainText('Hạng mục “Hương hoa” còn 250.000 đ chưa dùng');
  await approve.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(refusal).toContainText('Chưa thực hiện được');
  await expect(refusal).toContainText('vượt phần dự toán còn lại của hạng mục');
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Chờ duyệt');
  expect(server.state.expenses[0]!.state).toBe('SUBMITTED');

  // Sent back with a reason, corrected into a draft again, submitted and approved.
  await detail.getByRole('button', { name: 'Từ chối', exact: true }).click();
  const reject = page.getByRole('dialog', { name: 'Từ chối khoản chi?' });
  await reject.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(reject.getByText('Nhập lý do từ chối.', { exact: true })).toBeVisible();
  await reject.getByLabel('Lý do từ chối *').fill('Vượt dự toán hương hoa');
  await reject.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(reject).toBeHidden();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Bị từ chối');
  await expect(
    detail.locator('.finance-cash-facts div').filter({ hasText: 'Lý do từ chối' }).locator('dd'),
  ).toHaveText('Vượt dự toán hương hoa');
  await detail.getByRole('button', { name: 'Sửa lại', exact: true }).click();
  const form = page.locator('.finance-expense-form');
  await expect(form.getByLabel('Số tiền (đồng) *')).toHaveValue('300.000');
  await form.getByLabel('Số tiền (đồng) *').fill('250000');
  await form.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Bản nháp');
  await expect(detail.locator('.finance-cash-facts')).toContainText('Lý do bị từ chối lần trước');
  await detail.getByRole('button', { name: 'Trình duyệt', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Trình duyệt khoản chi?' })
    .getByRole('button', { name: 'Trình duyệt', exact: true })
    .click();
  await detail.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await approve.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã duyệt, chờ chi');
  await expect(spendFact(page, 'Đang giữ')).toHaveText('450.000 đ');

  // Not enough money of the expense's own source: cash on hand never pays a transfer.
  await detail.getByRole('button', { name: 'Danh sách khoản chi' }).click();
  await page
    .getByRole('button', { name: 'Xem khoản chi Đặt cỗ trả bằng chuyển khoản', exact: true })
    .click();
  await detail.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toContainText('chuyển khoản có thể chi 0 đ');
  await approve.getByRole('button', { name: 'Duyệt chi', exact: true }).click();
  await expect(approve).toBeHidden();
  await expect(refusal).toContainText('tiền mặt và chuyển khoản tính riêng');
  expect(server.state.expenses[1]!.state).toBe('SUBMITTED');

  // Cancelling an approved expense releases what it held.
  await detail.getByRole('button', { name: 'Danh sách khoản chi' }).click();
  await page.getByRole('button', { name: 'Xem khoản chi Đặt cọc mâm cỗ', exact: true }).click();
  await detail.getByRole('button', { name: 'Hủy khoản chi', exact: true }).click();
  const cancel = page.getByRole('dialog', { name: 'Hủy khoản chi?' });
  await expect(cancel).toContainText('Hủy sẽ giải phóng 200.000 đ đang giữ cho khoản chi này');
  await cancel.getByRole('button', { name: 'Hủy khoản chi', exact: true }).click();
  await expect(cancel.getByText('Nhập lý do hủy.', { exact: true })).toBeVisible();
  await cancel.getByLabel('Lý do hủy *').fill('Nhà hàng trả lại tiền cọc');
  await cancel.getByRole('button', { name: 'Hủy khoản chi', exact: true }).click();
  await expect(cancel).toBeHidden();
  await expect(
    page.getByText(/Đã hủy khoản chi “Đặt cọc mâm cỗ”; 200.000 đ đang giữ đã được giải phóng/),
  ).toBeVisible();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã hủy');
  await expect(spendFact(page, 'Đang giữ')).toHaveText('250.000 đ');
  await expect(detail.getByRole('button', { name: 'Hủy khoản chi', exact: true })).toHaveCount(0);
  expect(
    server.sent.map((item) => (item.body as { action?: string }).action ?? item.method),
  ).toEqual(['APPROVE', 'REJECT', 'PUT', 'SUBMIT', 'APPROVE', 'APPROVE', 'CANCEL']);
  expect(server.sent[2]!.body).toMatchObject({ expectedVersion: 2, amount: 250000 });
  expect(traffic.misses).toEqual([]);
  await expectPlainWords(page, 'khoản chi bị từ chối');
});

test('without the evidence store nothing is paid; a lost answer is resent once; a used voucher number and a stale expense ask again', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1));
  server.state.cash.push(cashOnHand(1_000_000));
  server.state.expenses.push(
    spend(701, {
      state: 'APPROVED',
      version: 2,
      budgetItemId: 611,
      description: 'Thuê rạp che lễ',
      payee: 'Dịch vụ rạp cưới Phúc An',
      amount: 300_000,
      ...approvedBy,
    }),
    spend(702, {
      state: 'APPROVED',
      version: 2,
      budgetItemId: 611,
      description: 'Thuê bàn ghế',
      payee: 'Dịch vụ rạp cưới Phúc An',
      amount: 200_000,
      ...approvedBy,
    }),
    spend(703, { state: 'SUBMITTED', version: 1, description: 'Mua nến', amount: 50_000 }),
  );
  server.state.storageDown = true;
  const { uploads } = await openExpenses(page, owner, server);
  const detail = page.locator('.finance-cash-detail');
  const pay = page.getByRole('dialog', { name: 'Ghi nhận đã chi?' });
  await page.getByRole('button', { name: 'Xem khoản chi Thuê rạp che lễ', exact: true }).click();
  await detail.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await pay.getByLabel('Số chứng từ chi *').fill('PC-20261022-101');
  await pay.getByLabel('Minh chứng đã chi *').setInputFiles(proofFile('hoa-don-rap.png'));
  await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  // The store is not set up: the dialog keeps the form and the file; nothing is paid.
  await expect(pay.getByRole('alert')).toContainText(
    'Kho lưu minh chứng chưa sẵn sàng nên chưa ghi nhận đã chi',
  );
  await expect(pay.getByRole('alert')).toContainText('tiền vẫn được giữ');
  await expect(pay.locator('.finance-cash-hint')).toContainText('hoa-don-rap.png');
  await expect(pay.getByLabel('Số chứng từ chi *')).toHaveValue('PC-20261022-101');
  expect(server.sent).toHaveLength(0);
  expect(uploads).toHaveLength(0);
  expect(server.state.expenses[0]!.state).toBe('APPROVED');
  await expectPlainWords(page, 'kho minh chứng chưa sẵn sàng khi chi');

  // The store is back; the payment goes through but its answer is lost on the way.
  server.state.storageDown = false;
  server.loseNext.add('expense-action');
  await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await expect(pay.getByText('Chưa kết nối được', { exact: true })).toBeVisible();
  await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await expect(pay).toBeHidden();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã chi');
  // The second press reused the ready proof and replayed the same command: written once.
  expect(server.proofCalls.map((call) => call.status)).toEqual([503, 201, 200]);
  expect(uploads.filter((call) => call.method === 'PUT')).toHaveLength(1);
  expect(server.sent).toHaveLength(2);
  expect(server.sent[1]!.key).toBe(server.sent[0]!.key);
  expect(server.sent[1]!.raw).toBe(server.sent[0]!.raw);
  expect(server.state.expenses[0]!.version).toBe(3);

  // A voucher number the clan already used: the dialog keeps the file and its ready proof.
  await detail.getByRole('button', { name: 'Danh sách khoản chi' }).click();
  await page.getByRole('button', { name: 'Xem khoản chi Thuê bàn ghế', exact: true }).click();
  await detail.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await pay.getByLabel('Số chứng từ chi *').fill('PC-20261022-101');
  await pay.getByLabel('Minh chứng đã chi *').setInputFiles(proofFile('hoa-don-ban-ghe.png'));
  await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await expect(pay.getByText(/Số chứng từ này đã dùng cho một giao dịch khác/)).toBeVisible();
  await expect(pay.getByLabel('Số chứng từ chi *')).toHaveAttribute('aria-invalid', 'true');
  await expect(pay.locator('.finance-cash-hint')).toContainText('hoa-don-ban-ghe.png');
  await pay.getByLabel('Số chứng từ chi *').fill('PC-20261022-102');
  await pay.getByRole('button', { name: 'Ghi nhận đã chi', exact: true }).click();
  await expect(pay).toBeHidden();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Đã chi');
  // One proof for both presses; the changed number was a new choice with a new key.
  expect(server.proofCalls.map((call) => call.status)).toEqual([503, 201, 200, 201, 200]);
  expect(server.sent[3]!.key).not.toBe(server.sent[2]!.key);
  expect(server.sent[3]!.body).toMatchObject({ proofId: 902, reference: 'PC-20261022-102' });

  // An expense changed elsewhere: the refusal reloads it, and the owner chooses again.
  await detail.getByRole('button', { name: 'Danh sách khoản chi' }).click();
  await page.getByRole('button', { name: 'Xem khoản chi Mua nến', exact: true }).click();
  server.state.expenses[2]!.version = 2;
  await detail.getByRole('button', { name: 'Từ chối', exact: true }).click();
  const reject = page.getByRole('dialog', { name: 'Từ chối khoản chi?' });
  await reject.getByLabel('Lý do từ chối *').fill('Đã có nến của chi trên');
  await reject.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(reject).toBeHidden();
  await expect(panel(page)).toContainText(
    'Khoản chi vừa được cập nhật ở nơi khác nên chưa từ chối. Dữ liệu đã được tải lại',
  );
  expect(server.sent[4]!.body).toMatchObject({ expectedVersion: 1, action: 'REJECT' });
  await detail.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await reject.getByLabel('Lý do từ chối *').fill('Đã có nến của chi trên');
  // A double press sends one command.
  await reject.getByRole('button', { name: 'Từ chối', exact: true }).dblclick();
  await expect(reject).toBeHidden();
  await expect(detail.locator('.finance-plan-badges')).toHaveText('Bị từ chối');
  expect(server.sent).toHaveLength(6);
  expect(server.sent[5]!.body).toMatchObject({ expectedVersion: 2, action: 'REJECT' });
  expect(server.sent[5]!.key).not.toBe(server.sent[4]!.key);
  await expectPlainWords(page, 'khoản chi sau xung đột');
});

test('a member sees only approved and paid expenses, without payee, voucher, reasons or evidence', async ({
  page,
}, testInfo) => {
  const server = planServer(member, 1, approvedPlan(1));
  server.state.cash.push(cashOnHand(1_000_000));
  server.state.expenses.push(
    spend(701, { description: 'Nháp mua hoa' }),
    spend(702, { state: 'SUBMITTED', version: 1, description: 'Chờ duyệt thuê loa' }),
    spend(703, {
      state: 'APPROVED',
      version: 2,
      budgetItemId: 611,
      description: 'Đặt cỗ 10 mâm',
      amount: 600_000,
      ...approvedBy,
      decisionReason: 'Lý do riêng của chủ họ',
    }),
    spend(704, {
      state: 'PAID',
      version: 4,
      description: 'Mua hương hoa',
      payee: 'Cửa hàng hoa riêng tư',
      amount: 150_000,
      returnedAmount: 20_000,
      ...approvedBy,
      paidById: owner.meta.user.id,
      paidAt: '2026-10-21T15:30:00',
      paymentReference: 'PC-RIENG-TU-001',
      decisionReason: 'Ghi chú riêng của chủ họ',
    }),
    spend(705, { state: 'REJECTED', version: 2, description: 'Mua pháo hoa' }),
    spend(706, { state: 'CANCELLED', version: 1, description: 'Thuê xe đưa đón' }),
  );
  server.state.proofs.push({
    id: 901,
    purpose: 'EXPENSE_PAYMENT',
    expenseId: 704,
    mime: 'image/png',
    sizeBytes: png.length,
    state: 'READY',
    target: 3,
    uploaded: true,
    used: true,
  });
  const { traffic, uploads } = await openExpenses(page, member, server);
  await expect(panel(page).getByRole('heading', { name: 'Khoản chi', exact: true })).toBeVisible();
  const rows = page.locator('.finance-expense-table tbody tr');
  await expect(rows).toHaveCount(2);
  for (const text of ['Mua hương hoa', 'Đã chi', 'đã thu hồi 20.000 đ', '21/10/2026'])
    await expect(rows.nth(0)).toContainText(text);
  for (const text of ['Đặt cỗ 10 mâm', 'Mâm cỗ', '600.000 đ', 'Đã duyệt, chờ chi'])
    await expect(rows.nth(1)).toContainText(text);
  await expect(page.getByRole('columnheader', { name: 'Người nhận tiền' })).toHaveCount(0);
  await expect(page.locator('.finance-expense .finance-facts')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ghi khoản chi', exact: true })).toHaveCount(0);
  for (const hidden of [
    'Nháp mua hoa',
    'Chờ duyệt thuê loa',
    'Mua pháo hoa',
    'Thuê xe đưa đón',
    'Cửa hàng hoa riêng tư',
    'PC-RIENG-TU-001',
    'Lý do riêng của chủ họ',
  ])
    await expect(panel(page)).not.toContainText(hidden);
  await rows.nth(0).getByRole('button', { name: 'Xem khoản chi Mua hương hoa' }).click();
  const detail = page.locator('.finance-cash-detail');
  await expect(detail.locator('.finance-plan-badges')).toContainText('Đã chi');
  const facts = detail.locator('.finance-cash-facts');
  for (const [label, value] of [
    ['Số tiền', '150.000 đ'],
    ['Hạng mục', 'Hương hoa'],
    ['Hình thức chi', 'Tiền mặt'],
    ['Ngày chi', '21/10/2026 · 15:30'],
    ['Đã thu hồi', '20.000 đ · còn 130.000 đ'],
  ])
    await expect(facts.locator('div').filter({ hasText: label }).locator('dd')).toHaveText(value);
  for (const label of ['Người nhận tiền', 'Số chứng từ chi', 'Ghi chú khi duyệt'])
    await expect(facts).not.toContainText(label);
  await expect(detail.getByRole('heading', { name: 'Minh chứng' })).toHaveCount(0);
  await expect(detail).toContainText('minh chứng chỉ chủ dòng họ xem được');
  for (const name of [
    'Trình duyệt',
    'Duyệt chi',
    'Từ chối',
    'Hủy khoản chi',
    'Ghi nhận đã chi',
    'Ghi nhận thu hồi',
    'Sửa',
  ])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  // A member never reads the owner's books or evidence, and writes nothing.
  const asked = traffic.calls.map((call) => `${call.path}?${call.query}`);
  expect(asked).toContain('/clans/3/events/1/finance/expenses?page=0&size=20');
  expect(
    asked.some((path) => /\/finance\/(report|contributions|entries|history|proofs)/.test(path)),
  ).toBe(false);
  expect(uploads).toEqual([]);
  expect(traffic.writes).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
  await expectPlainWords(page, 'khoản chi của thành viên');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('expense-member-1280.png') });
});

test('before collection opens, the expense tab says so, reads no expense, and leads the owner to the plan', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1, { state: 'APPROVED', version: 1 }));
  const { traffic } = await openExpenses(page, owner, server);
  await expect(panel(page).getByText('Chưa mở thu', { exact: true })).toBeVisible();
  await expect(panel(page)).toContainText('trước khi ghi khoản chi');
  expect(traffic.calls.some((call) => /\/finance\/(expenses|report)/.test(call.path))).toBe(false);
  await panel(page).getByRole('button', { name: 'Đến Kế hoạch & dự toán' }).click();
  await expect(page).toHaveURL(/\/events\/1\?tab=plan$/);
  await expectPlainWords(page, 'chưa mở thu khoản chi');
});

// Phần 4: báo cáo, sổ, đóng thu và quyết toán (§8–9, §11.4–11.5).
const eventCampaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: 9,
  clanId: 3,
  version: 2,
  status: 'OPEN',
  name: 'Quyên góp giỗ cụ Thuận',
  currency: 'VND',
  eventId: 1,
  ...overrides,
});
/** After the event of 3 November: settlement then depends on the books only. */
const afterEvent = '2026-11-04T03:00:00Z';
/**
 * Money already in and out: 700.000 by bank (SePay), a receipt of 500.000 in cash confirmed
 * with its proof, and 150.000 paid in cash for incense with its proof.
 */
function booksOf(server: ReturnType<typeof planServer>, source: BankRow['source'] = 'SEPAY') {
  server.state.bankReceived = 700_000;
  server.state.bankRows.push({
    id: 41,
    campaignId: 9,
    donorId: member.meta.user.id,
    donorName: member.meta.user.fullName,
    source,
    state: 'SUCCESS',
    declaredAmount: 700_000,
    confirmedAmount: 700_000,
    refundedAmount: 0,
    recordedById: null,
    recordedByName: null,
    recordedAt: '2026-10-21T07:00:00.5',
  });
  server.state.cash.push(cashOnHand(500_000));
  server.state.expenses.push(
    spend(701, {
      ...approvedBy,
      state: 'PAID',
      version: 3,
      description: 'Mua hương hoa',
      amount: 150_000,
      paidById: owner.meta.user.id,
      paidAt: '2026-10-21T15:00:00',
      paymentReference: 'PC-20261021-001',
    }),
  );
  const ready = { mime: 'image/png', sizeBytes: png.length, state: 'READY' as const };
  server.state.proofs.push(
    {
      id: 901,
      purpose: 'CASH_RECEIPT',
      cashContributionId: 801,
      ...ready,
      target: 0,
      uploaded: true,
      used: true,
    },
    {
      id: 902,
      purpose: 'EXPENSE_PAYMENT',
      expenseId: 701,
      ...ready,
      target: 2,
      uploaded: true,
      used: true,
    },
  );
  const by = {
    planId: 501,
    source: 'OWNER_ATTESTED' as const,
    actorId: 1,
    actorName: owner.meta.user.fullName,
  };
  server.state.entries.push(
    {
      ...by,
      id: 1,
      kind: 'CASH_RECEIPT',
      method: 'CASH',
      amount: 500_000,
      cashContributionId: 801,
      expenseId: null,
      proofId: 901,
      reference: 'PT-20261021-001',
      reason: 'Đã nhận đủ tiền tại nhà thờ họ',
      occurredAt: '2026-10-21T08:30:00',
      recordedAt: '2026-10-21T09:00:00.5',
    },
    {
      ...by,
      id: 2,
      kind: 'EXPENSE_PAYMENT',
      method: 'CASH',
      amount: 150_000,
      cashContributionId: null,
      expenseId: 701,
      proofId: 902,
      reference: 'PC-20261021-001',
      reason: 'Đã thanh toán theo hóa đơn',
      occurredAt: '2026-10-21T15:00:00',
      recordedAt: '2026-10-21T15:01:00.5',
    },
  );
}
const headline = (page: Page, label: string) =>
  page
    .locator('.finance-report-headline > div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');
const tableRow = (page: Page, table: string, label: string) =>
  page
    .getByRole('table', { name: table })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: label, exact: true }) })
    .getByRole('cell');

async function openReport(
  page: Page,
  rec: Recording,
  server: ReturnType<typeof planServer>,
  now?: string,
) {
  const uploads = await serveStorage(page, server);
  const traffic = await serve(page, rec, server.handlers);
  await signIn(page, rec);
  if (now) await page.clock.setFixedTime(new Date(now));
  await go(page, '/events/1?tab=report');
  return { traffic, uploads };
}

test('the owner reads what came in, went out and is left, closes the campaign and collection, finishes what is open and settles', async ({
  page,
}, testInfo) => {
  const server = planServer(owner, 1, approvedPlan(1));
  booksOf(server);
  server.state.cash.push(waiting(802, { amount: 150_000 }));
  server.state.expenses.push(
    spend(703, { state: 'SUBMITTED', version: 1, description: 'Mua nến', amount: 50_000 }),
  );
  server.state.campaigns.push(
    eventCampaign(),
    eventCampaign({ id: 10, eventId: 2, name: 'Đợt khác' }),
  );
  const { traffic, uploads } = await openReport(page, owner, server, afterEvent);
  await expect(page.getByRole('tab', { name: 'Báo cáo', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // The three figures the clan asked for, from the server's report, bank and cash apart.
  await expect(headline(page, 'Đã thu')).toContainText('1.200.000 đ');
  await expect(headline(page, 'Đã thu').locator('small')).toHaveText([
    'Chuyển khoản 700.000 đ',
    'Tiền mặt 500.000 đ',
  ]);
  await expect(headline(page, 'Đã chi')).toContainText('150.000 đ');
  await expect(headline(page, 'Còn lại')).toContainText('1.050.000 đ');
  const sources = 'Thu chi theo nguồn tiền';
  await expect(tableRow(page, sources, 'Đã thu')).toHaveText([
    '700.000 đ',
    '500.000 đ',
    '1.200.000 đ',
  ]);
  await expect(tableRow(page, sources, 'Đã chi')).toHaveText(['0 đ', '150.000 đ', '150.000 đ']);
  await expect(tableRow(page, sources, 'Còn lại')).toHaveText([
    '700.000 đ',
    '350.000 đ',
    '1.050.000 đ',
  ]);
  // Rows with nothing in them anywhere (refund holds, moves between campaigns) are left out.
  await expect(page.getByRole('rowheader', { name: 'Đang giữ để hoàn tiền' })).toHaveCount(0);
  const budget = 'Dự toán và thực chi theo hạng mục';
  await expect(tableRow(page, budget, 'Hương hoa')).toHaveText([
    'Chưa làm',
    '250.000 đ',
    '150.000 đ',
    '0 đ',
    '100.000 đ',
  ]);
  await expect(page.locator('.finance-report')).toContainText(
    'không phải số dư tài khoản ngân hàng',
  );

  // Nothing settles yet, and each step says what it still needs.
  const settle = page.locator('.finance-settle');
  await expect(settle.getByText('Đợt “Quyên góp giỗ cụ Thuận” đang nhận đóng góp.')).toBeVisible();
  await expect(settle.getByText(/Đợt khác/)).toHaveCount(0);
  const closeButton = settle.getByRole('button', { name: 'Đóng thu', exact: true });
  const settleButton = settle.getByRole('button', { name: 'Quyết toán', exact: true });
  await expect(closeButton).toBeDisabled();
  await expect(closeButton).toHaveAccessibleDescription(
    'Còn thiếu: đóng 1 đợt quyên góp đang mở ở bước 1.',
  );
  await expect(settleButton).toBeDisabled();
  await expect(settleButton).toHaveAccessibleDescription(
    'Còn thiếu: đóng 1 đợt quyên góp đang mở; đóng thu; xác nhận hoặc từ chối 1 phiếu tiền mặt; ghi nhận đã chi hoặc hủy 1 khoản chi.',
  );
  await expect(settle).toContainText('Sự kiện đã kết thúc (03/11/2026 · 11:00).');
  await expectNoSideScroll(page);
  await page.screenshot({ path: testInfo.outputPath('report-owner-1280.png'), fullPage: true });

  // The campaign changed elsewhere: the refusal reloads the list, then it closes.
  server.state.campaigns[0]!.version = 3;
  const closeCampaign = page.getByRole('dialog', { name: 'Đóng đợt quyên góp?' });
  await settle.getByRole('button', { name: 'Đóng đợt', exact: true }).click();
  await expect(closeCampaign).toContainText('Đợt đã đóng không mở lại được.');
  await closeCampaign.getByRole('button', { name: 'Đóng đợt', exact: true }).click();
  await expect(closeCampaign).toBeHidden();
  await expect(settle).toContainText(
    'Đợt quyên góp vừa được cập nhật ở nơi khác nên chưa đóng. Danh sách đã được tải lại',
  );
  await settle.getByRole('button', { name: 'Đóng đợt', exact: true }).click();
  await closeCampaign.getByRole('button', { name: 'Đóng đợt', exact: true }).dblclick();
  await expect(closeCampaign).toBeHidden();
  await expect(settle.getByText(/Đã đóng đợt quyên góp “Quyên góp giỗ cụ Thuận”/)).toBeVisible();
  await expect(settle.getByText('Không còn đợt quyên góp nào của sự kiện đang mở.')).toBeVisible();
  const closes = traffic.writes.filter(
    (call) => call.path === '/clans/3/donation-campaigns/9/close',
  );
  expect(closes.map((call) => call.body)).toEqual([{ expectedVersion: 2 }, { expectedVersion: 3 }]);
  expect(server.state.campaigns.map((row) => row.status)).toEqual(['CLOSED', 'OPEN']);

  // Collection closes with the plan version and a reason; nothing new comes in after it.
  await expect(closeButton).toBeEnabled();
  await closeButton.click();
  const closing = page.getByRole('dialog', { name: 'Đóng thu?' });
  await expect(closing).toContainText('Đã thu 1.200.000 đ, đã chi 150.000 đ, còn lại 1.050.000 đ.');
  await expect(closing.getByLabel('Lý do (ghi vào lịch sử kế hoạch)')).toHaveValue(
    'Kết thúc nhận đóng góp cho sự kiện',
  );
  await closing.getByRole('button', { name: 'Đóng thu', exact: true }).click();
  await expect(closing).toBeHidden();
  await expect(settle.getByText(/Đã đóng thu\. Sự kiện không nhận thêm đóng góp/)).toBeVisible();
  expect(server.sent.at(-1)).toMatchObject({
    method: 'POST',
    path: '/clans/3/events/1/finance/plan/actions',
    body: { expectedVersion: 4, action: 'CLOSE', reason: 'Kết thúc nhận đóng góp cho sự kiện' },
    type: expect.stringContaining('application/json'),
  });
  expect(server.sent.at(-1)!.key).toMatch(keyPattern);
  await expect(page.locator('.finance-report .finance-plan-badges')).toContainText('Đã đóng thu');

  // What is still open is finished where it lives, then the checks are read again.
  await settle.getByRole('button', { name: 'Đến Thu tiền mặt' }).click();
  await expect(page.getByRole('tab', { name: 'Thu tiền mặt', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('button', { name: 'Xem phiếu PT-20261021-002', exact: true }).click();
  await page
    .locator('.finance-cash-detail')
    .getByRole('button', { name: 'Từ chối phiếu', exact: true })
    .click();
  const reject = page.getByRole('dialog', { name: 'Từ chối phiếu thu?' });
  await reject.getByLabel('Lý do từ chối *').fill('Phiếu ghi trùng');
  await reject.getByRole('button', { name: 'Từ chối phiếu', exact: true }).click();
  await expect(reject).toBeHidden();
  await page.getByRole('tab', { name: 'Báo cáo', exact: true }).click();
  await expect(settle.getByText('Không còn phiếu tiền mặt chờ xác nhận.')).toBeVisible();
  await settle.getByRole('button', { name: 'Đến Khoản chi' }).click();
  await page.getByRole('button', { name: 'Xem khoản chi Mua nến', exact: true }).click();
  await page
    .locator('.finance-cash-detail')
    .getByRole('button', { name: 'Hủy khoản chi', exact: true })
    .click();
  const cancel = page.getByRole('dialog', { name: 'Hủy khoản chi?' });
  await cancel.getByLabel('Lý do hủy *').fill('Đã có nến của chi trên');
  await cancel.getByRole('button', { name: 'Hủy khoản chi', exact: true }).click();
  await expect(cancel).toBeHidden();
  await page.getByRole('tab', { name: 'Báo cáo', exact: true }).click();
  await expect(settle.getByText('Không còn khoản chi chưa xong.')).toBeVisible();

  // Settling closes the books; a double press sends one command, and nothing moves money.
  await expect(settleButton).toBeEnabled();
  await settleButton.click();
  const settling = page.getByRole('dialog', { name: 'Quyết toán tài chính sự kiện?' });
  await expect(settling).toContainText('Số tiền còn lại được giữ lại trong sổ sự kiện');
  await settling.getByRole('button', { name: 'Quyết toán', exact: true }).dblclick();
  await expect(settling).toBeHidden();
  await expect(
    settle.getByText(/Đã quyết toán tài chính sự kiện\. Báo cáo đã được chốt/),
  ).toBeVisible();
  await expect(settle).toContainText(
    'Số còn lại 1.050.000 đ không bắt buộc bằng 0 và được giữ lại trong sổ sự kiện',
  );
  const settles = server.sent.filter(
    (call) => (call.body as { action?: string }).action === 'SETTLE',
  );
  expect(settles).toHaveLength(1);
  expect(settles[0]!.body).toEqual({
    expectedVersion: 7,
    action: 'SETTLE',
    reason: 'Quyết toán tài chính sự kiện',
  });
  await expect(page.locator('.finance-report .finance-plan-badges')).toContainText('Đã quyết toán');
  await expect(page.locator('.finance-report')).toContainText(
    'Số liệu đã chốt khi quyết toán lúc 04/11/2026 · 10:00.',
  );
  await expect(headline(page, 'Còn lại')).toContainText('1.050.000 đ');

  // The owner's books: every pledge, every movement with its proof, every command.
  const books = page.locator('.finance-books');
  await books.getByText('Danh sách đóng góp', { exact: true }).click();
  const pledges = page.getByRole('table', { name: 'Danh sách đóng góp của sự kiện' });
  await expect(pledges.getByRole('row')).toHaveCount(4);
  // Bank and cash together; nobody is named as recorder of what the bank reconciliation recorded,
  // and the method cell does not repeat "Chuyển khoản" under itself.
  const bankPledge = pledges.getByRole('row').filter({ hasText: 'Chuyển khoản' });
  await expect(bankPledge.getByRole('cell')).toHaveText([
    'Chuyển khoảnHệ thống tự ghi nhận',
    'Đã ghi nhận',
    '700.000 đ',
    '700.000 đ',
    '—',
    '21/10/202614:00',
  ]);
  await expect(pledges.getByRole('row').filter({ hasText: 'Đã từ chối' })).toContainText(
    '150.000 đ0 đ',
  );
  await books.getByText('Sổ thu chi kèm minh chứng', { exact: true }).click();
  const ledger = page.getByRole('table', { name: 'Sổ thu chi của sự kiện' });
  await expect(ledger.getByRole('row')).toHaveCount(3);
  await expect(ledger.getByRole('row').nth(1)).toContainText('Chi tiền');
  await expect(ledger.getByRole('row').nth(1)).toContainText('−150.000 đ');
  await expect(ledger.getByRole('row').nth(2)).toContainText('+500.000 đ');
  await ledger.getByRole('button', { name: 'Chi tiết chi tiền PC-20261021-001' }).click();
  const entry = page.locator('.finance-book-entry');
  await entry.getByRole('button', { name: 'Xem minh chứng 1', exact: true }).click();
  await expect(
    entry.getByRole('img', { name: 'Minh chứng 1 của chi tiền PC-20261021-001' }),
  ).toBeVisible();
  expect(uploads.filter((call) => call.method === 'GET')).toHaveLength(1);
  await books.getByText('Lịch sử thao tác', { exact: true }).click();
  const history = page.getByRole('table', { name: 'Lịch sử thao tác tài chính của sự kiện' });
  await expect(history.getByRole('row').nth(1)).toContainText('Quyết toán');
  await expect(history.getByRole('row').nth(1)).toContainText('Đã quyết toán');
  for (const [operation, result] of [
    ['Hủy khoản chi', 'Đã hủy'],
    ['Từ chối phiếu thu', 'Đã từ chối'],
    ['Đóng thu', 'Đã đóng thu'],
  ])
    await expect(
      history
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: operation, exact: true }) }),
    ).toContainText(result);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'báo cáo và quyết toán');
  await page.screenshot({ path: testInfo.outputPath('report-settled-1280.png'), fullPage: true });
});

test('settling waits for the event and says why; a stale plan reloads, a refusal explains, a lost answer is resent once', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1, { state: 'CLOSED' }));
  booksOf(server);
  const { traffic } = await openReport(page, owner, server);
  const settle = page.locator('.finance-settle');
  const settleButton = settle.getByRole('button', { name: 'Quyết toán', exact: true });
  // 22 October: the event of 3 November is not over yet.
  await expect(settleButton).toBeDisabled();
  await expect(settleButton).toHaveAccessibleDescription(
    'Còn thiếu: chờ sự kiện kết thúc (03/11/2026 · 11:00).',
  );
  await expect(settle).toContainText(
    'Sự kiện kết thúc lúc 03/11/2026 · 11:00; quyết toán được từ lúc đó.',
  );
  expect(server.sent).toHaveLength(0);

  // After the event, from another screen and back.
  await page.clock.setFixedTime(new Date(afterEvent));
  await page.getByRole('tab', { name: 'Kế hoạch & dự toán', exact: true }).click();
  await page.getByRole('tab', { name: 'Báo cáo', exact: true }).click();
  await expect(settleButton).toBeEnabled();

  // The plan changed elsewhere: nothing is settled, the page shows the newer plan.
  server.state.plan!.version = 5;
  const settling = page.getByRole('dialog', { name: 'Quyết toán tài chính sự kiện?' });
  await settleButton.click();
  await settling.getByRole('button', { name: 'Quyết toán', exact: true }).click();
  await expect(settling).toBeHidden();
  await expect(settle).toContainText(
    'Kế hoạch vừa được cập nhật ở nơi khác nên chưa quyết toán. Dữ liệu đã được tải lại',
  );
  expect(server.sent[0]!.body).toMatchObject({ expectedVersion: 4, action: 'SETTLE' });

  // Something only the server knows still blocks it (here the event's end moved later).
  server.state.eventOver = false;
  await settleButton.click();
  await settling.getByRole('button', { name: 'Quyết toán', exact: true }).click();
  await expect(settling).toBeHidden();
  await expect(settle.getByText('Chưa thực hiện được', { exact: true })).toBeVisible();
  await expect(settle).toContainText('Chưa quyết toán được: cần đã đóng thu, sự kiện đã kết thúc');
  expect(server.sent[1]!.body).toMatchObject({ expectedVersion: 5, action: 'SETTLE' });
  expect(server.sent[1]!.key).not.toBe(server.sent[0]!.key);

  // The settlement goes through but its answer is lost: pressing again replays it.
  server.state.eventOver = true;
  server.loseNext.add('action');
  await settleButton.click();
  await settling.getByRole('button', { name: 'Quyết toán', exact: true }).click();
  await expect(settling.getByText('Chưa kết nối được', { exact: true })).toBeVisible();
  await settling.getByRole('button', { name: 'Quyết toán', exact: true }).click();
  await expect(settling).toBeHidden();
  await expect(page.locator('.finance-settle.is-settled')).toBeVisible();
  expect(server.sent).toHaveLength(4);
  expect(server.sent[3]!.key).toBe(server.sent[2]!.key);
  expect(server.sent[3]!.raw).toBe(server.sent[2]!.raw);
  expect(server.state.plan!.state).toBe('SETTLED');
  expect(server.state.audits.filter((row) => row.operation === 'PLAN_SETTLE:501')).toHaveLength(1);

  // A settled plan takes nothing more: the other tabs keep their records to read only.
  await page.getByRole('tab', { name: 'Khoản chi', exact: true }).click();
  await expect(panel(page)).toContainText(
    'Kế hoạch đã quyết toán; các khoản chi được giữ để tra cứu.',
  );
  await expect(page.getByRole('button', { name: 'Ghi khoản chi' })).toHaveCount(0);
  expect(traffic.misses).toEqual([]);
  await expectPlainWords(page, 'quyết toán bị từ chối');
});

test('a member reads the summary only, and after the owner signs out the next account sees nothing of the owner books', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1, { environment: 'SANDBOX' }));
  booksOf(server, 'SEPAY_SANDBOX');
  await openReport(page, owner, server);
  // Sandbox environment stays internal; the report presents plain clan wording without test badges.
  await expect(page.locator('.finance-report .finance-plan-badges')).not.toContainText('Kiểm thử');
  await expect(page.locator('.finance-report')).not.toContainText('chế độ kiểm thử');
  const books = page.locator('.finance-books');
  await books.getByText('Danh sách đóng góp', { exact: true }).click();
  await expect(page.getByRole('table', { name: 'Danh sách đóng góp của sự kiện' })).toContainText(
    'Hệ thống tự ghi nhận',
  );
  await expect(
    page.getByRole('table', { name: 'Danh sách đóng góp của sự kiện' }),
  ).not.toContainText('kiểm thử');
  await books.getByText('Sổ thu chi kèm minh chứng', { exact: true }).click();
  await expect(page.getByRole('table', { name: 'Sổ thu chi của sự kiện' })).toContainText(
    'PC-20261021-001',
  );

  // Signing out and in as a member in the same tab, without reloading it.
  await page.locator('aside.desktop-sidebar').getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).not.toHaveURL(/\/events/);
  // The member's answers from now on: the newest route answers first, so nothing reaches the
  // owner's handlers (or any real server) any more.
  const memberServer = planServer(member, 1);
  Object.assign(memberServer.state, server.state);
  // The report cannot be read at first, and can be tried again. Every read fails until the retry:
  // the plan is already loaded when the tab opens, so a dev build may read the report twice.
  memberServer.state.failReports = Number.POSITIVE_INFINITY;
  const traffic = await serve(page, member, memberServer.handlers);
  await go(page, '/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(member.meta.user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('StitchContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const clan = page
    .locator('dialog[open], .clan-scope')
    .getByRole('button', { name: new RegExp(member.meta.clan) })
    .first();
  if (await clan.isVisible().catch(() => false)) await clan.click();
  await go(page, '/events/1?tab=report');
  await expect(panel(page).getByRole('button', { name: 'Thử lại' })).toBeVisible();
  memberServer.state.failReports = 0;
  await panel(page).getByRole('button', { name: 'Thử lại' }).click();
  await expect(headline(page, 'Đã thu')).toContainText('1.200.000 đ');
  await expect(headline(page, 'Còn lại')).toContainText('1.050.000 đ');
  await expect(
    page.getByRole('table', { name: 'Dự toán và thực chi theo hạng mục' }),
  ).toBeVisible();
  await expect(panel(page)).toContainText(
    'Danh sách người đóng góp, sổ thu chi kèm minh chứng và lịch sử thao tác chỉ chủ dòng họ xem được.',
  );
  await expect(page.locator('.finance-settle, .finance-books')).toHaveCount(0);
  await expect(page.getByText('PC-20261021-001')).toHaveCount(0);
  // The member never asks for the owner's books or campaigns to close (the server says 403).
  expect(
    traffic.calls.some((call) =>
      /\/finance\/(contributions|entries|history)|\/donation-campaigns/.test(call.path),
    ),
  ).toBe(false);
  expect(traffic.writes).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
  await expectPlainWords(page, 'báo cáo của thành viên');
});

test('a cash refund: a failed upload goes again to the same ticket, a used voucher number keeps the dialog, a proof filed for another purpose asks for a new one', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1));
  server.state.cash.push(
    cashOnHand(500_000),
    waiting(802, {
      state: 'CONFIRMED',
      version: 1,
      amount: 200_000,
      confirmedById: owner.meta.user.id,
      confirmedAt: '2026-10-21T09:30:00',
    }),
  );
  server.state.failUploads = 1;
  const { uploads } = await openCash(page, owner, server);
  const detail = page.locator('.finance-cash-detail');
  const refund = page.getByRole('dialog', { name: 'Ghi nhận hoàn tiền mặt?' });
  await page.getByRole('button', { name: 'Xem phiếu PT-20261021-001', exact: true }).click();
  await detail.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await refund.getByLabel('Số tiền hoàn (đồng) *').fill('100000');
  // The number of another receipt of the clan: the server refuses it as already used.
  await refund.getByLabel('Số chứng từ hoàn tiền *').fill('PT-20261021-002');
  await refund.getByLabel('Minh chứng đã trả lại tiền *').setInputFiles(proofFile('bien-nhan.png'));
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  // The store did not take the file: nothing is written, the dialog keeps everything.
  await expect(refund.getByRole('alert')).toContainText('Chưa xác nhận lưu tệp');
  expect(server.sent).toHaveLength(0);
  expect(server.proofCalls.map((call) => call.status)).toEqual([201]);
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await expect(
    refund.getByText(/Số chứng từ này đã dùng cho một khoản tiền mặt khác/),
  ).toBeVisible();
  await expect(refund.getByLabel('Số chứng từ hoàn tiền *')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(refund.locator('.finance-cash-hint')).toContainText('bien-nhan.png');
  // Same ticket again for the file, then finalized once; no second reserve.
  expect(uploads.filter((call) => call.method === 'PUT')).toHaveLength(2);
  expect(server.proofCalls.map((call) => call.status)).toEqual([201, 200]);
  await refund.getByLabel('Số chứng từ hoàn tiền *').fill('PH-20261022-001');
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await expect(refund).toBeHidden();
  await expect(
    page.getByText('Đã ghi nhận hoàn 100.000 đ cho phiếu PT-20261021-001.'),
  ).toBeVisible();
  // The ready proof served the changed number too; that number was a new choice, a new key.
  expect(server.proofCalls.map((call) => call.status)).toEqual([201, 200]);
  expect(server.sent).toHaveLength(2);
  expect(server.sent[1]!.key).not.toBe(server.sent[0]!.key);
  expect(server.sent[1]!.body).toMatchObject({ proofId: 901, reference: 'PH-20261022-001' });

  // The server filed the next proof for another purpose: the refund is refused and reloaded.
  server.state.wrongPurpose = true;
  await detail.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await refund.getByLabel('Số tiền hoàn (đồng) *').fill('50000');
  await refund.getByLabel('Số chứng từ hoàn tiền *').fill('PH-20261022-002');
  await refund
    .getByLabel('Minh chứng đã trả lại tiền *')
    .setInputFiles(proofFile('bien-nhan-2.png'));
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await expect(refund).toBeHidden();
  await expect(panel(page)).toContainText('Tệp minh chứng chưa dùng được');
  expect(server.state.cash[0]!.refundedAmount).toBe(100_000);
  // The next press asks for a new proof of the right purpose.
  await detail.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await refund.getByLabel('Số tiền hoàn (đồng) *').fill('50000');
  await refund.getByLabel('Số chứng từ hoàn tiền *').fill('PH-20261022-002');
  await refund
    .getByLabel('Minh chứng đã trả lại tiền *')
    .setInputFiles(proofFile('bien-nhan-2.png'));
  await refund.getByRole('button', { name: 'Ghi nhận hoàn tiền', exact: true }).click();
  await expect(refund).toBeHidden();
  await expect(
    page.getByText('Đã ghi nhận hoàn 50.000 đ cho phiếu PT-20261021-001.'),
  ).toBeVisible();
  expect(server.proofCalls.map((call) => call.status)).toEqual([201, 200, 201, 200, 201, 200]);
  expect(server.sent.at(-1)!.body).toMatchObject({ proofId: 903, amount: 50000 });
  expect(server.state.cash[0]!.refundedAmount).toBe(150_000);
  await expectPlainWords(page, 'hoàn tiền mặt sau lỗi');
});

test('cancelling an event that still holds money says how much and what is left to do (round 7, P1-2)', async ({
  page,
}) => {
  const server = planServer(owner, 1, approvedPlan(1));
  server.state.cash.push(cashOnHand(400_000));
  const traffic = await serve(page, owner, { ...ownerReads, ...server.handlers });
  await signIn(page, owner);
  await go(page, '/events/1');
  await page.getByRole('button', { name: 'Thao tác khác' }).click();
  await page.getByRole('button', { name: 'Hủy sự kiện', exact: true }).click();
  const ask = page.getByRole('dialog', { name: 'Hủy sự kiện?' });
  await expect(ask).toContainText('Sự kiện đang giữ 400.000 đ');
  await expect(ask).toContainText('Hủy sự kiện không tự hoàn tiền');
  await expect(ask).toContainText('không nhận thêm phiếu thu tiền mặt');
  await ask.getByRole('button', { name: 'Giữ sự kiện', exact: true }).click();
  await expect(ask).toBeHidden();
  expect(traffic.writes).toEqual([]);
});

test('budget coverage turns red when collected is short and green once the budget is met', async ({
  page,
}, testInfo) => {
  const server = planServer(owner, 1, approvedPlan(1));
  booksOf(server);
  await openReport(page, owner, server, afterEvent);

  // 1.200.000 đ collected against 1.250.000 đ budget → shortfall (red).
  const status = page.locator('.finance-budget-status');
  await expect(status).toHaveAttribute('data-budget-status', 'shortfall');
  await expect(status).toHaveClass(/is-shortfall/);
  await expect(status).toContainText('Thiếu 50.000 đ');
  await expect(status).toContainText('Thực thu 1.200.000 đ / Dự toán 1.250.000 đ (96%)');

  // Switch to Plan tab: same shortfall indicator appears under plan facts.
  await page.getByRole('tab', { name: 'Kế hoạch & dự toán', exact: true }).click();
  await expect(page.locator('.finance-plan .finance-budget-status')).toHaveClass(/is-shortfall/);
  await expect(page.locator('.finance-plan .finance-budget-status')).toContainText(
    'Thiếu 50.000 đ',
  );

  // Add another confirmed 200.000 đ bank receipt → 1.400.000 đ collected (+150.000 đ surplus → green).
  server.state.bankReceived += 200_000;
  await page.clock.setFixedTime(new Date(Date.parse(afterEvent) + 10_000));
  await page.getByRole('tab', { name: 'Báo cáo', exact: true }).click();
  await expect(status).toHaveAttribute('data-budget-status', 'sufficient');
  await expect(status).toHaveClass(/is-sufficient/);
  await expect(status).toContainText('Đủ dự toán · Dư 150.000 đ');
  await expect(status).toContainText('Thực thu 1.400.000 đ / Dự toán 1.250.000 đ (112%)');
  await expect(page.locator('.finance-report-headline .finance-fact-status')).toHaveClass(
    /is-sufficient/,
  );
  await expect(page.locator('.finance-report-table tfoot td.finance-report-ok')).toContainText(
    '1.100.000 đ',
  );
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'dự trù thu chi đủ dự toán');
  await page.screenshot({
    path: testInfo.outputPath('report-sufficient-1280.png'),
    fullPage: true,
  });
  await page.getByRole('tab', { name: 'Kế hoạch & dự toán', exact: true }).click();
  await expect(page.locator('.finance-plan .finance-budget-status')).toHaveClass(/is-sufficient/);
  await expect(page.locator('.finance-plan .finance-budget-status')).toContainText(
    'Đủ dự toán · Dư 150.000 đ',
  );
  await page.screenshot({
    path: testInfo.outputPath('plan-sufficient-1280.png'),
    fullPage: true,
  });
});
