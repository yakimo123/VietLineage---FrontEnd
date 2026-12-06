import { z } from 'zod';
import type { BudgetRevisionInput, CollectionDeadlineInput } from './plan-adjustments';
import { ApiError, apiDataRequest } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { downloadSignedFile } from '@/shared/api/signed-transfer';
import {
  privateFileSchema,
  serverId,
  serverPage,
  serverVersion,
} from '@/features/backend-events/model';
import { campaignSchema, type Campaign } from '@/features/backend-donations/model';
import {
  auditSchema,
  cashReportSchema,
  cashSchema,
  commandSchema,
  contributionSchema,
  entrySchema,
  expenseReportSchema,
  expenseSchema,
  planSchema,
  proofSchema,
  proofUploadSchema,
  reportSchema,
  workState,
  type CashInput,
  type ExpenseInput,
  type PaymentInput,
  type PlanInput,
  type RefundInput,
  type ReturnInput,
  type WorkState,
} from './model';

const id = (value: number) => String(serverId.parse(value));
const page = (value: number) => z.number().int().min(0).max(100_000).parse(value);
const finance = (clanId: number, eventId: number) =>
  `/clans/${id(clanId)}/events/${id(eventId)}/finance`;
const foreign = () => new Error('Phản hồi không thuộc sự kiện đang xem.');

/** CONFIRM and REFUND name a ready proof of the receipt; REJECT only says why. */
export type CashActionBody =
  | { action: 'CONFIRM'; reason: string; proofId: number }
  | { action: 'REJECT'; reason: string }
  | ({ action: 'REFUND'; proofId: number } & RefundInput);
/** SUBMIT, APPROVE, REJECT and CANCEL say why; a payment or a return names its ready proof. */
export type ExpenseActionBody =
  | { action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'CANCEL'; reason: string }
  | ({ action: 'RECORD_PAYMENT'; proofId: number } & PaymentInput)
  | ({ action: 'RECORD_RETURN'; proofId: number } & ReturnInput);
/** A proof is for one cash receipt or one expense, never both (BE: exactly one of the ids). */
export type ProofRequest = { expectedVersion: number; mime: string; sizeBytes: number } & (
  | { purpose: 'CASH_RECEIPT' | 'CASH_REFUND'; cashContributionId: number }
  | { purpose: 'EXPENSE_PAYMENT' | 'EXPENSE_RETURN'; expenseId: number }
);

type Pending = { epoch: number; body: string; key: string; running?: Promise<unknown> };
/** Memory only: a reload signs out, and the key alone never holds any money or personal data. */
const pending = new Map<string, Pending>();
/** The server answered for sure (refused, or found nothing): the next press is a new action. */
const answered = (error: unknown) =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;

/**
 * One write the owner asked for. Its Idempotency-Key and exact body stay fixed until the server
 * answers for sure, so pressing again after a timeout or a lost answer replays the same command
 * instead of writing twice, and a second press while it runs joins the first. Any other body is
 * a new choice and gets a new key; the expected version in it still guards against stale data.
 */
export function sendCommand<T>(
  slot: string,
  body: unknown,
  send: (key: string, body: string) => Promise<T>,
): Promise<T> {
  const epoch = tokenSessionEpoch();
  const text = JSON.stringify(body);
  const previous = pending.get(slot);
  const same = previous?.epoch === epoch && previous.body === text ? previous : undefined;
  if (same?.running) return same.running as Promise<T>;
  const current: Pending = same ?? { epoch, body: text, key: crypto.randomUUID() };
  pending.set(slot, current);
  const running = Promise.resolve()
    .then(() => send(current.key, current.body))
    .then(
      (result) => {
        if (pending.get(slot) === current) pending.delete(slot);
        return result;
      },
      (error: unknown) => {
        if (pending.get(slot) === current) {
          if (answered(error)) pending.delete(slot);
          else current.running = undefined;
        }
        throw error;
      },
    );
  current.running = running;
  return running;
}

/** Every page of a list, 100 rows a page, up to a bound; `complete` says whether the end was met. */
async function everyPage<T>(
  read: (index: number) => Promise<{ content: T[]; last: boolean }>,
  pages = 20,
) {
  const items: T[] = [];
  for (let index = 0; index < pages; index++) {
    const result = await read(index);
    items.push(...result.content);
    if (result.last || !result.content.length) return { items, complete: true };
  }
  return { items, complete: false };
}
const unfinished = new Set(['DRAFT', 'SUBMITTED', 'APPROVED']);

function write(path: string, method: 'POST' | 'PUT' | 'PATCH', body: unknown) {
  return sendCommand(`${method} ${path}`, body, (key, text) =>
    apiDataRequest(path, commandSchema, {
      method,
      body: text,
      headers: { 'Idempotency-Key': key },
    }),
  );
}

export const eventFinanceRepository = {
  /** The event's plan; `null` when there is none the caller may see (members never see drafts). */
  async plan(clanId: number, eventId: number, signal?: AbortSignal) {
    try {
      const plan = await apiDataRequest(`${finance(clanId, eventId)}/plan`, planSchema, { signal });
      if (plan.clanId !== clanId || plan.eventId !== eventId)
        throw new Error('Phản hồi không thuộc sự kiện đang xem.');
      return { ...plan, items: [...plan.items].sort((a, b) => a.position - b.position) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  reviseBudget(clanId: number, eventId: number, version: number, input: BudgetRevisionInput) {
    return write(`${finance(clanId, eventId)}/plan/budget`, 'PATCH', {
      expectedVersion: serverVersion.parse(version),
      ...input,
    });
  },
  collectionDeadline(
    clanId: number,
    eventId: number,
    version: number,
    input: CollectionDeadlineInput,
  ) {
    return write(`${finance(clanId, eventId)}/plan/collection-deadline`, 'PATCH', {
      expectedVersion: serverVersion.parse(version),
      ...input,
    });
  },
  createPlan(clanId: number, eventId: number, input: PlanInput) {
    return write(`${finance(clanId, eventId)}/plan`, 'POST', input);
  },
  /** PUT replaces every item of a draft; item ids and progress are not kept. */
  updatePlan(clanId: number, eventId: number, expectedVersion: number, input: PlanInput) {
    return write(`${finance(clanId, eventId)}/plan`, 'PUT', {
      expectedVersion: serverVersion.parse(expectedVersion),
      ...input,
    });
  },
  /**
   * APPROVE locks the budget, OPEN starts collection, CLOSE ends it (no campaign of the event may
   * still be open) and SETTLE closes the books for good; every one needs a reason.
   */
  planAction(
    clanId: number,
    eventId: number,
    expectedVersion: number,
    action: 'APPROVE' | 'OPEN' | 'CLOSE' | 'SETTLE',
    reason: string,
  ) {
    return write(`${finance(clanId, eventId)}/plan/actions`, 'POST', {
      expectedVersion: serverVersion.parse(expectedVersion),
      action,
      reason,
    });
  },
  /** The expected version is the item's own, not the plan's. */
  progress(
    clanId: number,
    eventId: number,
    itemId: number,
    expectedVersion: number,
    state: WorkState,
  ) {
    return write(`${finance(clanId, eventId)}/plan/items/${id(itemId)}/progress`, 'PATCH', {
      expectedVersion: serverVersion.parse(expectedVersion),
      workState: workState.parse(state),
    });
  },

  /** Every cash receipt of the event, newest first. Owner only: members are refused (403). */
  cashList(clanId: number, eventId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${finance(clanId, eventId)}/cash-contributions?page=${page(index)}&size=20`,
      serverPage(cashSchema),
      { signal },
    );
  },
  /** The receipts written with the signed-in account as the donor. */
  cashMine(clanId: number, eventId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${finance(clanId, eventId)}/cash-contributions/me?page=${page(index)}&size=20`,
      serverPage(cashSchema),
      { signal },
    );
  },
  /** One receipt, for the owner or the donor it names; anyone else is answered as not found. */
  async cash(clanId: number, eventId: number, cashId: number, signal?: AbortSignal) {
    const cash = await apiDataRequest(
      `${finance(clanId, eventId)}/cash-contributions/${id(cashId)}`,
      cashSchema,
      { signal },
    );
    if (cash.id !== cashId) throw foreign();
    return cash;
  },
  /** The server's own cash totals: a receipt counts once confirmed, never while it waits. */
  async cashReport(clanId: number, eventId: number, signal?: AbortSignal) {
    const report = await apiDataRequest(`${finance(clanId, eventId)}/report`, cashReportSchema, {
      signal,
    });
    if (report.eventId !== eventId) throw foreign();
    return report;
  },
  /** A new receipt waits for confirmation; its expected version is the plan's. */
  createCash(clanId: number, eventId: number, expectedVersion: number, input: CashInput) {
    return write(`${finance(clanId, eventId)}/cash-contributions`, 'POST', {
      expectedVersion: serverVersion.parse(expectedVersion),
      ...input,
    });
  },
  /** CONFIRM, REJECT or REFUND one receipt; the expected version is the receipt's own. */
  cashAction(
    clanId: number,
    eventId: number,
    cashId: number,
    expectedVersion: number,
    body: CashActionBody,
  ) {
    return write(`${finance(clanId, eventId)}/cash-contributions/${id(cashId)}/actions`, 'POST', {
      expectedVersion: serverVersion.parse(expectedVersion),
      ...body,
    });
  },
  /** Expenses of the event, newest first: every one for the owner, APPROVED and PAID for members. */
  expenses(clanId: number, eventId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${finance(clanId, eventId)}/expenses?page=${page(index)}&size=20`,
      serverPage(expenseSchema),
      { signal },
    );
  },
  /** One expense; a member asking for one that is not approved or paid is answered as not found. */
  async expense(clanId: number, eventId: number, expenseId: number, signal?: AbortSignal) {
    const expense = await apiDataRequest(
      `${finance(clanId, eventId)}/expenses/${id(expenseId)}`,
      expenseSchema,
      { signal },
    );
    if (expense.id !== expenseId) throw foreign();
    return expense;
  },
  /** The server's spending totals: approved holds money, only paid counts as spent. */
  async expenseReport(clanId: number, eventId: number, signal?: AbortSignal) {
    const report = await apiDataRequest(`${finance(clanId, eventId)}/report`, expenseReportSchema, {
      signal,
    });
    if (report.eventId !== eventId) throw foreign();
    return report;
  },
  /** A new expense is a draft that holds no money yet; its expected version is the plan's. */
  createExpense(clanId: number, eventId: number, expectedVersion: number, input: ExpenseInput) {
    return write(`${finance(clanId, eventId)}/expenses`, 'POST', {
      expectedVersion: serverVersion.parse(expectedVersion),
      ...input,
    });
  },
  /** A draft or rejected expense, sent whole, becomes a draft again; the version is its own. */
  updateExpense(
    clanId: number,
    eventId: number,
    expenseId: number,
    expectedVersion: number,
    input: ExpenseInput,
  ) {
    return write(`${finance(clanId, eventId)}/expenses/${id(expenseId)}`, 'PUT', {
      expectedVersion: serverVersion.parse(expectedVersion),
      ...input,
    });
  },
  /** One step of an expense; the expected version is the expense's own. */
  expenseAction(
    clanId: number,
    eventId: number,
    expenseId: number,
    expectedVersion: number,
    body: ExpenseActionBody,
  ) {
    return write(`${finance(clanId, eventId)}/expenses/${id(expenseId)}/actions`, 'POST', {
      expectedVersion: serverVersion.parse(expectedVersion),
      ...body,
    });
  },
  /**
   * Reserve a proof for one receipt or expense. Reserve and finalize carry no Idempotency-Key and
   * no replay promise, so neither is ever sent again on its own; the signed link stays in memory.
   */
  async reserveProof(clanId: number, eventId: number, request: ProofRequest) {
    const target =
      'expenseId' in request
        ? { expenseId: serverId.parse(request.expenseId) }
        : { cashContributionId: serverId.parse(request.cashContributionId) };
    const reserved = await apiDataRequest(
      `${finance(clanId, eventId)}/proof-uploads`,
      proofUploadSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: serverVersion.parse(request.expectedVersion),
          purpose: request.purpose,
          ...target,
          mime: request.mime,
          sizeBytes: request.sizeBytes,
        }),
      },
    );
    const { proof } = reserved;
    const bound =
      'expenseId' in request
        ? proof.expenseId === request.expenseId && proof.cashContributionId == null
        : proof.cashContributionId === request.cashContributionId && proof.expenseId == null;
    if (!bound || proof.purpose !== request.purpose) throw foreign();
    return reserved;
  },
  /** After the file reached storage; the expected version is still the receipt's or expense's. */
  async finalizeProof(clanId: number, eventId: number, proofId: number, expectedVersion: number) {
    const proof = await apiDataRequest(
      `${finance(clanId, eventId)}/proof-uploads/${id(proofId)}/finalize`,
      proofSchema,
      {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: serverVersion.parse(expectedVersion) }),
      },
    );
    if (proof.id !== proofId) throw foreign();
    return proof;
  },
  /**
   * The whole report: the server's authoritative figures, bank and cash apart. Members may read
   * it once the plan is approved; after settlement it is the snapshot stored then.
   */
  async report(clanId: number, eventId: number, signal?: AbortSignal) {
    const report = await apiDataRequest(`${finance(clanId, eventId)}/report`, reportSchema, {
      signal,
    });
    if (report.eventId !== eventId) throw foreign();
    return report;
  },
  /** Bank and cash pledges of the event together, newest first. Owner only (members: 403). */
  contributions(clanId: number, eventId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${finance(clanId, eventId)}/contributions?page=${page(index)}&size=20`,
      serverPage(contributionSchema),
      { signal },
    );
  },
  /** Money written in the event books (cash in and back, paid and returned), newest first. Owner only. */
  entries(clanId: number, eventId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${finance(clanId, eventId)}/entries?page=${page(index)}&size=20`,
      serverPage(entrySchema),
      { signal },
    );
  },
  /** Every finance command and its result, newest first. Owner only. */
  history(clanId: number, eventId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${finance(clanId, eventId)}/history?page=${page(index)}&size=20`,
      serverPage(auditSchema),
      { signal },
    );
  },
  /** Bank campaigns of this event that still take donations: each must close before collection does. */
  async openCampaigns(clanId: number, eventId: number, signal?: AbortSignal) {
    const found = await everyPage(
      (index) =>
        apiDataRequest(
          `/clans/${id(clanId)}/donation-campaigns?status=OPEN&page=${page(index)}&size=100`,
          serverPage(campaignSchema),
          { signal },
        ),
      10,
    );
    if (found.items.some((campaign) => campaign.clanId !== clanId || campaign.status !== 'OPEN'))
      throw foreign();
    const campaigns: Campaign[] = found.items.filter((campaign) => campaign.eventId === eventId);
    return { campaigns, complete: found.complete };
  },
  /**
   * What the event's own records still leave open before settlement: cash receipts and bank
   * pledges waiting, and expenses not finished (draft, submitted or approved). Owner only.
   */
  async openWork(clanId: number, eventId: number, signal?: AbortSignal) {
    const [pledges, spending] = await Promise.all([
      everyPage((index) =>
        apiDataRequest(
          `${finance(clanId, eventId)}/contributions?page=${page(index)}&size=100`,
          serverPage(contributionSchema),
          { signal },
        ),
      ),
      everyPage((index) =>
        apiDataRequest(
          `${finance(clanId, eventId)}/expenses?page=${page(index)}&size=100`,
          serverPage(expenseSchema),
          { signal },
        ),
      ),
    ]);
    const waiting = (kind: 'CASH_CONTRIBUTION' | 'BANK_DONATION') =>
      pledges.items.filter((row) => row.resourceType === kind && row.state === 'PENDING').length;
    return {
      pendingCash: waiting('CASH_CONTRIBUTION'),
      pendingBank: waiting('BANK_DONATION'),
      openExpenses: spending.items.filter((row) => unfinished.has(row.state)).length,
      complete: pledges.complete && spending.complete,
    };
  },
  /** The evidence file itself; its short-lived link is used at once, never kept or shown. */
  async proofFile(clanId: number, eventId: number, proofId: number, signal?: AbortSignal) {
    const link = await apiDataRequest(
      `${finance(clanId, eventId)}/proofs/${id(proofId)}/download`,
      privateFileSchema,
      { signal },
    );
    return downloadSignedFile(link, signal);
  },
};
