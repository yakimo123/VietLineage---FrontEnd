import { z } from 'zod';
import {
  localDateTime,
  privateFileSchema,
  serverId,
  serverVersion,
} from '@/features/backend-events/model';

/** Server limit for every amount and for the plan total (whole đồng, BE EventFinanceInput). */
export const MAX_MONEY = 999_999_999_999;
export const MAX_QUANTITY = 1_000_000;
export const MAX_ITEMS = 100;
const money = z.number().int().min(0).max(MAX_MONEY);
const optionalText = z.string().nullish();

export const planState = z.enum(['DRAFT', 'APPROVED', 'FUNDRAISING', 'CLOSED', 'SETTLED']);
export const workState = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
export const environment = z.enum(['SANDBOX', 'LIVE']);
export type PlanState = z.infer<typeof planState>;
export type WorkState = z.infer<typeof workState>;
export type Environment = z.infer<typeof environment>;

export const budgetItemSchema = z.object({
  id: serverId,
  version: serverVersion,
  position: z.number().int().nonnegative(),
  name: z.string(),
  description: optionalText,
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  unitCost: money,
  plannedAmount: money,
  assigneeId: serverId.nullish(),
  assigneeName: optionalText,
  workState,
});
export type BudgetItem = z.infer<typeof budgetItemSchema>;

export const planSchema = z.object({
  id: serverId,
  clanId: serverId,
  eventId: serverId,
  version: serverVersion,
  name: z.string(),
  purpose: z.string(),
  environment,
  state: planState,
  budgetRevision: z.number().int().positive(),
  budgetTotal: money,
  createdById: serverId,
  approvedById: serverId.nullish(),
  // Vietnam business time; may carry fractions of a second.
  approvedAt: optionalText,
  settledById: serverId.nullish(),
  settledAt: optionalText,
  items: z.array(budgetItemSchema).max(MAX_ITEMS),
});
export type Plan = z.infer<typeof planSchema>;

/** A command answers with the resource it changed only; the plan is read again afterwards. */
export const commandSchema = z.object({
  resourceType: z.string(),
  resourceId: serverId,
  resultVersion: serverVersion,
  state: z.string(),
});

/** The body of POST/PUT …/finance/plan, without expectedVersion. */
export type PlanInput = {
  name: string;
  purpose: string;
  environment: Environment;
  items: {
    name: string;
    description?: string;
    quantity: number;
    unitCost: number;
    assigneeId?: number;
  }[];
};

export type ItemDraft = {
  key: string;
  name: string;
  description: string;
  quantity: string;
  unitCost: string;
  assigneeId: number | null;
  /** The name the server gave the assignee, kept when that account is no longer listed. */
  assigneeName?: string | null;
};
export type PlanDraft = {
  name: string;
  purpose: string;
  environment: Environment | null;
  items: ItemDraft[];
};

let lastKey = 0;
export const newItem = (): ItemDraft => ({
  key: `item-${++lastKey}`,
  name: '',
  description: '',
  quantity: '1',
  unitCost: '',
  assigneeId: null,
});
export function draftOf(plan: Plan | null, environment: Environment | null = null): PlanDraft {
  if (!plan) return { name: '', purpose: '', environment, items: [newItem()] };
  return {
    name: plan.name,
    purpose: plan.purpose,
    environment: plan.environment,
    items: [...plan.items]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        key: `item-${++lastKey}`,
        name: item.name,
        description: item.description ?? '',
        quantity: String(item.quantity),
        unitCost: String(item.unitCost),
        assigneeId: item.assigneeId ?? null,
        assigneeName: item.assigneeName,
      })),
  };
}

const wholeNumber = (value: string) => (/^\d{1,13}$/.test(value) ? Number(value) : null);
const quantityOf = (value: string) => {
  const result = wholeNumber(value);
  return result !== null && result >= 1 && result <= MAX_QUANTITY ? result : null;
};
const unitCostOf = (value: string) => {
  const result = wholeNumber(value);
  return result !== null && result <= MAX_MONEY ? result : null;
};

/** quantity × unit cost, exact (a million × the largest price is beyond JS safe integers). */
export function itemAmount(item: Pick<ItemDraft, 'quantity' | 'unitCost'>): bigint | null {
  const quantity = quantityOf(item.quantity);
  const unitCost = unitCostOf(item.unitCost);
  return quantity === null || unitCost === null ? null : BigInt(quantity) * BigInt(unitCost);
}
/** The plan total the server will compute, from the rows that are already valid. */
export function draftTotal(items: Pick<ItemDraft, 'quantity' | 'unitCost'>[]): bigint {
  return items.reduce((sum, item) => sum + (itemAmount(item) ?? 0n), 0n);
}

/** Java Character.isISOControl: C0, DEL and C1. The server refuses all of them, line breaks too. */
export function hasControl(value: string) {
  return Array.from(value).some((character) => {
    const point = character.codePointAt(0)!;
    return point <= 0x1f || (point >= 0x7f && point <= 0x9f);
  });
}
function text(value: string, max: number, label: string, required: boolean) {
  const clean = value.trim();
  if (!clean) return required ? { problem: `Nhập ${label}.` } : { value: undefined };
  if (clean.length > max) return { problem: `Tối đa ${max.toLocaleString('vi-VN')} ký tự.` };
  if (hasControl(clean)) return { problem: 'Viết liền một dòng, không dùng ký tự đặc biệt.' };
  return { value: clean };
}

type ItemField = 'name' | 'description' | 'quantity' | 'unitCost';
export type DraftProblems = {
  name?: string;
  purpose?: string;
  environment?: string;
  items?: string;
  total?: string;
  item: Record<string, Partial<Record<ItemField, string>>>;
};
export type DraftCheck =
  { ok: true; input: PlanInput; total: number } | { ok: false; problems: DraftProblems };

/** Mirrors the server's plan rules so a refusal is explained beside the field, before sending. */
export function checkPlanDraft(draft: PlanDraft): DraftCheck {
  const problems: DraftProblems = { item: {} };
  const name = text(draft.name, 255, 'tên kế hoạch', true);
  const purpose = text(draft.purpose, 2000, 'mục đích của kế hoạch', true);
  if (name.problem) problems.name = name.problem;
  if (purpose.problem) problems.purpose = purpose.problem;
  if (!draft.environment) problems.environment = 'Chọn tiền thật hay thử nghiệm.';
  if (!draft.items.length) problems.items = 'Thêm ít nhất một hạng mục.';
  if (draft.items.length > MAX_ITEMS) problems.items = `Tối đa ${MAX_ITEMS} hạng mục.`;
  const items: PlanInput['items'] = [];
  for (const row of draft.items) {
    const found: Partial<Record<ItemField, string>> = {};
    const itemName = text(row.name, 255, 'tên hạng mục', true);
    const description = text(row.description, 2000, 'mô tả', false);
    const quantity = quantityOf(row.quantity);
    const unitCost = unitCostOf(row.unitCost);
    if (itemName.problem) found.name = itemName.problem;
    if (description.problem) found.description = description.problem;
    if (quantity === null) found.quantity = 'Từ 1 đến 1.000.000.';
    if (unitCost === null) found.unitCost = 'Số nguyên đồng, tối đa 999.999.999.999.';
    if (Object.keys(found).length) problems.item[row.key] = found;
    else
      items.push({
        name: itemName.value!,
        ...(description.value ? { description: description.value } : {}),
        quantity: quantity!,
        unitCost: unitCost!,
        ...(row.assigneeId != null ? { assigneeId: row.assigneeId } : {}),
      });
  }
  const total = draftTotal(draft.items);
  if (total > BigInt(MAX_MONEY)) problems.total = 'Tổng dự toán tối đa 999.999.999.999 đồng.';
  else if (draft.items.length && total === 0n && !Object.keys(problems.item).length)
    problems.total = 'Tổng dự toán phải lớn hơn 0 đồng.';
  const failed =
    problems.name ||
    problems.purpose ||
    problems.environment ||
    problems.items ||
    problems.total ||
    Object.keys(problems.item).length;
  if (failed || !draft.environment) return { ok: false, problems };
  return {
    ok: true,
    input: { name: name.value!, purpose: purpose.value!, environment: draft.environment, items },
    total: Number(total),
  };
}

/** A required line of text, by the same rules as the plan fields (trimmed, one line, length). */
export function requiredLine(value: string, max: number, label: string) {
  return text(value, max, label, true);
}

// Thu tiền mặt (BE 858aeb0, tài liệu 15 mục 5 và 7).
export const cashState = z.enum(['PENDING', 'CONFIRMED', 'REJECTED']);
export type CashState = z.infer<typeof cashState>;
const accountName = z.string().nullish();
const positiveMoney = z.number().int().min(1).max(MAX_MONEY);

/** A receipt the owner wrote for cash handed over in person (CASH / OWNER_ATTESTED). */
export const cashSchema = z.object({
  id: serverId,
  version: serverVersion,
  planId: serverId,
  state: cashState,
  donorId: serverId,
  donorName: accountName,
  collectedById: serverId,
  collectedByName: accountName,
  recordedById: serverId,
  recordedByName: accountName,
  confirmedById: serverId.nullish(),
  receiptNumber: z.string(),
  amount: positiveMoney,
  refundedAmount: money,
  // Vietnam business time; confirmedAt may carry fractions of a second.
  receivedAt: z.string(),
  confirmedAt: optionalText,
  note: z.string(),
  decisionReason: optionalText,
  /** Every ready evidence file of the receipt: the receipt itself and any refund. */
  proofIds: z.array(serverId),
});
export type Cash = z.infer<typeof cashSchema>;

/** What is left to hand back: a receipt stays CONFIRMED even once all of it was refunded. */
export const refundable = (cash: Pick<Cash, 'amount' | 'refundedAmount'>) =>
  Math.max(0, cash.amount - cash.refundedAmount);

export const proofMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const MAX_PROOF_BYTES = 5_242_880;
export const proofSchema = z.object({
  id: serverId,
  version: serverVersion,
  planId: serverId,
  purpose: z.string(),
  cashContributionId: serverId.nullish(),
  mime: z.string(),
  sizeBytes: z.number().int().positive(),
  state: z.enum(['PENDING', 'VERIFYING', 'READY', 'FAILED']),
  expiresAt: z.string(),
});
export type Proof = z.infer<typeof proofSchema>;
/** The reserved proof and the signed link the file goes to; the link stays in memory only. */
export const proofUploadSchema = z.object({ proof: proofSchema, upload: privateFileSchema });
export type ProofUpload = z.infer<typeof proofUploadSchema>;

/** One image or PDF, 1 byte to 5 MiB, as the server accepts evidence. */
export function proofFileProblem(file: Pick<Blob, 'type' | 'size'> | null) {
  if (!file) return 'Chọn ảnh hoặc tệp PDF làm minh chứng.';
  if (!(proofMimes as readonly string[]).includes(file.type))
    return 'Chỉ nhận ảnh JPEG, PNG, WebP hoặc tệp PDF.';
  if (file.size < 1 || file.size > MAX_PROOF_BYTES) return 'Tệp minh chứng tối đa 5 MB.';
  return null;
}

const total = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
/** The cash side of GET …/finance/report, the server's own figures (the report tab reads more). */
export const cashReportSchema = z.object({
  planId: serverId,
  eventId: serverId,
  cash: z.object({
    received: total,
    refunded: total,
    balance: z.number().int().safe(),
    available: z.number().int().safe(),
  }),
});
export type CashReport = z.infer<typeof cashReportSchema>;

/** A datetime-local value as the server's wall clock, `yyyy-MM-ddTHH:mm:ss`; null if not a time. */
export function wallClockOf(value: string) {
  const clean = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(clean)) return null;
  const full = clean.length === 16 ? `${clean}:00` : clean;
  return localDateTime.safeParse(full).success ? full : null;
}
const amountOf = (value: string) => {
  const result = wholeNumber(value);
  return result !== null && result >= 1 && result <= MAX_MONEY ? result : null;
};
const amountProblem = 'Nhập số nguyên đồng, từ 1 đến 999.999.999.999.';

export type CashDraft = {
  donorId: number | null;
  collectedById: number | null;
  receiptNumber: string;
  amount: string;
  receivedAt: string;
  note: string;
};
/** The body of POST …/cash-contributions, without expectedVersion (the plan's). */
export type CashInput = {
  donorId: number;
  collectedById: number;
  receiptNumber: string;
  amount: number;
  receivedAt: string;
  note: string;
};
export type CashProblems = Partial<Record<keyof CashDraft, string>>;

/** Mirrors the server's receipt rules; `now` is the Vietnam wall clock (no future receipts). */
export function checkCashDraft(
  draft: CashDraft,
  now: string,
): { ok: true; input: CashInput } | { ok: false; problems: CashProblems } {
  const problems: CashProblems = {};
  if (draft.donorId == null) problems.donorId = 'Chọn người đóng góp.';
  if (draft.collectedById == null) problems.collectedById = 'Chọn người đã nhận tiền.';
  const receipt = text(draft.receiptNumber, 128, 'số phiếu thu', true);
  if (receipt.problem) problems.receiptNumber = receipt.problem;
  const amount = amountOf(draft.amount);
  if (amount === null) problems.amount = amountProblem;
  const receivedAt = wallClockOf(draft.receivedAt);
  if (!receivedAt) problems.receivedAt = 'Chọn ngày giờ nhận tiền.';
  else if (receivedAt > now) problems.receivedAt = 'Ngày giờ nhận tiền không được ở tương lai.';
  const note = text(draft.note, 2000, 'ghi chú', true);
  if (note.problem) problems.note = note.problem;
  if (Object.keys(problems).length) return { ok: false, problems };
  return {
    ok: true,
    input: {
      donorId: draft.donorId!,
      collectedById: draft.collectedById!,
      receiptNumber: receipt.value!,
      amount: amount!,
      receivedAt: receivedAt!,
      note: note.value!,
    },
  };
}

export type RefundDraft = { amount: string; reference: string; occurredAt: string; reason: string };
export type RefundInput = { amount: number; reference: string; occurredAt: string; reason: string };
export type RefundProblems = Partial<Record<keyof RefundDraft, string>>;

/** A cash refund: no more than is left, not before the money came in, not in the future. */
export function checkRefundDraft(
  draft: RefundDraft,
  cash: Pick<Cash, 'amount' | 'refundedAmount' | 'receivedAt'>,
  now: string,
): { ok: true; input: RefundInput } | { ok: false; problems: RefundProblems } {
  const problems: RefundProblems = {};
  const left = refundable(cash);
  const amount = amountOf(draft.amount);
  if (amount === null) problems.amount = amountProblem;
  else if (amount > left)
    problems.amount = `Tối đa ${left.toLocaleString('vi-VN')} đ, phần chưa hoàn của phiếu.`;
  const reference = text(draft.reference, 128, 'số chứng từ hoàn tiền', true);
  if (reference.problem) problems.reference = reference.problem;
  const occurredAt = wallClockOf(draft.occurredAt);
  if (!occurredAt) problems.occurredAt = 'Chọn ngày giờ trả lại tiền.';
  else if (occurredAt > now) problems.occurredAt = 'Ngày giờ trả lại không được ở tương lai.';
  else if (occurredAt < cash.receivedAt.slice(0, 19))
    problems.occurredAt = 'Ngày giờ trả lại không được trước lúc nhận tiền.';
  const reason = text(draft.reason, 2000, 'lý do hoàn tiền', true);
  if (reason.problem) problems.reason = reason.problem;
  if (Object.keys(problems).length) return { ok: false, problems };
  return {
    ok: true,
    input: {
      amount: amount!,
      reference: reference.value!,
      occurredAt: occurredAt!,
      reason: reason.value!,
    },
  };
}
