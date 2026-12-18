import { pathId, parseMoney, apiVersion, type FinancialAction, type Campaign } from './model';
import { vietnamWallClock } from '@/shared/lib/vietnam-time';
/** True when text contains ASCII control characters (U+0000–U+001F, U+007F). */
export function hasControlCharacter(value: string) {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}
export type FinancialDraft = {
  reason: string;
  amount: string;
  proofId: string;
  bankReference: string;
  bankOccurredAt: string;
  childId: string;
  childVersion: string;
  consentId: string;
  targetCampaignId: string;
  sourceVersion: string;
  targetVersion: string;
  decision: string;
  issueState: string;
  noOutstanding: boolean;
};
export const emptyFinancialDraft: FinancialDraft = {
  reason: '',
  amount: '',
  proofId: '',
  bankReference: '',
  bankOccurredAt: '',
  childId: '',
  childVersion: '',
  consentId: '',
  targetCampaignId: '',
  sourceVersion: '',
  targetVersion: '',
  decision: '',
  issueState: 'UNDER_REVIEW',
  noOutstanding: false,
};
export function inputId(value: string): number {
  if (!/^\d+$/.test(value)) throw new Error('Mã định danh phải là số nguyên dương.');
  return Number(pathId(Number(value)));
}
export function inputVersion(value: string): number {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new Error('Phiên bản phải là số nguyên không âm.');
  return Number(value);
}
export function localTime(value: string): string {
  const normalized = value.length === 16 ? `${value}:00` : value;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(normalized);
  if (!match) throw new Error('Nhập ngày giờ hợp lệ theo giờ Việt Nam.');
  const [, year, month, day, hour, minute, second] = match.map(Number);
  const timestamp = Date.UTC(year!, month! - 1, day!, hour!, minute!, second!);
  const roundTrip = new Date(timestamp).toISOString().slice(0, 19);
  if (year! < 1000 || year! > 9999 || roundTrip !== normalized)
    throw new Error('Nhập ngày giờ có thật theo giờ Việt Nam.');
  return normalized;
}
export function buildFinancialBody(
  action: FinancialAction,
  expectedVersion: number,
  draft: FinancialDraft,
) {
  apiVersion.parse(expectedVersion);
  const reason = inputText(draft.reason, 'Lý do', 2000);
  const body: Record<string, unknown> = { expectedVersion, reason };
  const amount = (allowZero = false) => parseMoney(draft.amount, allowZero);
  const bank = () => {
    if (
      !draft.bankReference ||
      draft.bankReference !== draft.bankReference.trim() ||
      draft.bankReference.length > 128 ||
      hasControlCharacter(draft.bankReference)
    )
      throw new Error('Mã giao dịch ngân hàng phải có 1–128 ký tự.');
    const bankOccurredAt = localTime(draft.bankOccurredAt);
    if (Date.parse(`${bankOccurredAt}+07:00`) > Date.now())
      throw new Error('Ngày giờ giao dịch ngân hàng không được ở tương lai.');
    return { bankReference: draft.bankReference, bankOccurredAt };
  };
  const refund = () => {
    body.expectedRequestVersion = inputVersion(draft.childVersion);
    inputId(draft.childId);
  };
  switch (action) {
    case 'review':
      body.decision = draft.decision || 'CONFIRM_RECEIPT';
      if (body.decision === 'CONFIRM_RECEIPT')
        Object.assign(body, {
          amount: amount(),
          proofId: inputId(draft.proofId),
          ...bank(),
          ...(draft.consentId ? { mismatchConsentId: inputId(draft.consentId) } : {}),
        });
      else if (body.decision !== 'REJECT_CLAIM')
        throw new Error('Quyết định đối chiếu không hợp lệ.');
      break;
    case 'request-refund':
      body.amount = amount();
      break;
    case 'review-refund':
      refund();
      body.decision = draft.decision || 'APPROVE';
      if (body.decision === 'APPROVE') body.amount = amount();
      else if (body.decision !== 'REJECT') throw new Error('Quyết định hoàn tiền không hợp lệ.');
      break;
    case 'withdraw-refund':
      refund();
      break;
    case 'release-refund':
      refund();
      if (!draft.noOutstanding)
        throw new Error(
          'Cần xác nhận không còn giao dịch hoàn đang chờ trước khi giải phóng phần giữ.',
        );
      body.noOutstandingTransfer = true;
      break;
    case 'record-refund':
      refund();
      Object.assign(body, { amount: amount(), proofId: inputId(draft.proofId), ...bank() });
      break;
    case 'open-issue':
      break;
    case 'review-issue':
      inputId(draft.childId);
      if (!['UNDER_REVIEW', 'RESOLVED'].includes(draft.issueState))
        throw new Error('Trạng thái phản ánh không hợp lệ.');
      body.state = draft.issueState;
      break;
    case 'amount-consent':
      Object.assign(body, { amount: amount(true), ...bank() });
      break;
    case 'adjust':
      Object.assign(body, {
        correctedAmount: amount(true),
        proofId: inputId(draft.proofId),
        mismatchConsentId: inputId(draft.consentId),
      });
      break;
    case 'disposition':
      body.choice = draft.decision || 'REFUND';
      if (body.choice === 'CHANGE_PURPOSE')
        Object.assign(body, {
          amount: amount(),
          targetCampaignId: inputId(draft.targetCampaignId),
          expectedCampaignVersion: inputVersion(draft.sourceVersion),
          expectedTargetCampaignVersion: inputVersion(draft.targetVersion),
        });
      else if (body.choice !== 'REFUND') throw new Error('Lựa chọn xử lý không hợp lệ.');
      break;
  }
  return body;
}
function inputText(value: string, label: string, max: number) {
  const text = value.trim();
  if (!text || text.length > max || hasControlCharacter(text))
    throw new Error(
      `${label} phải có từ 1 đến ${max.toLocaleString('vi-VN')} ký tự, không chứa ký tự điều khiển.`,
    );
  return text;
}
export type CampaignDraft = {
  name: string;
  purpose: string;
  cancellationRules: string;
  supportContact: string;
  eventId: string;
  fundAccountId: string;
  fundVersion: string;
  targetAmount: string;
  opensAt: string;
  closesAt: string;
};
/** PATCH only changed fields. A blank fund ID means keep the existing immutable snapshot. */
export function buildCampaignBody(draft: CampaignDraft, current: Campaign | null) {
  if (current?.status === 'CANCELLED') throw new Error('Chiến dịch đã hủy không thể chỉnh sửa.');
  if (current && current.status !== 'DRAFT') {
    const supportContact = inputText(draft.supportContact, 'Liên hệ hỗ trợ', 500);
    if (supportContact === current.supportContact) throw new Error('Chưa có thay đổi để lưu.');
    return { expectedVersion: current.version, supportContact };
  }
  const optionalText = (value: string, label: string, max: number) =>
    value.trim() ? inputText(value, label, max) : null;
  const fields = {
    name: inputText(draft.name, 'Tên chiến dịch', 255),
    purpose: optionalText(draft.purpose, 'Mục đích', 2000),
    cancellationRules: optionalText(draft.cancellationRules, 'Quy tắc khi hủy', 2000),
    supportContact: optionalText(draft.supportContact, 'Liên hệ hỗ trợ', 500),
    targetAmount: draft.targetAmount ? parseMoney(draft.targetAmount) : null,
    eventId: draft.eventId ? inputId(draft.eventId) : null,
    opensAt: draft.opensAt ? localTime(draft.opensAt) : null,
    closesAt: draft.closesAt ? localTime(draft.closesAt) : null,
  };
  if (fields.closesAt && (!fields.opensAt || fields.closesAt <= fields.opensAt))
    throw new Error('Thời điểm kết thúc phải sau thời điểm bắt đầu.');
  if (!current && fields.closesAt && fields.closesAt <= vietnamWallClock(new Date()))
    throw new Error('Ngày kết thúc đợt quyên góp mới phải ở tương lai.');
  const body: Record<string, unknown> = current ? { expectedVersion: current.version } : {};
  for (const [key, value] of Object.entries(fields)) {
    const previous = current?.[key as keyof Campaign] ?? null;
    if (!current || value !== previous) body[key] = value;
  }
  if (draft.fundAccountId) {
    body.fundAccountId = inputId(draft.fundAccountId);
    body.expectedFundAccountVersion = inputVersion(draft.fundVersion);
  }
  if (!current) body.currency = 'VND';
  if (current && Object.keys(body).length === 1) throw new Error('Chưa có thay đổi để lưu.');
  return body;
}
