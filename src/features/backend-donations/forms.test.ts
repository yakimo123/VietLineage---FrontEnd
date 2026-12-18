import { describe, expect, it } from 'vitest';
import {
  buildCampaignBody,
  buildFinancialBody,
  emptyFinancialDraft,
  inputId,
  inputVersion,
  localTime,
  type CampaignDraft,
  type FinancialDraft,
} from './forms';
import {
  campaignSchema,
  commandSchema,
  donationSchema,
  moneyLabel,
  noticeSchema,
  parseMoney,
  type FinancialAction,
} from './model';

const reason = 'Đã kiểm tra hồ sơ';
const draft: FinancialDraft = {
  ...emptyFinancialDraft,
  reason,
  amount: '100000',
  proofId: '8',
  bankReference: 'TXN-123',
  bankOccurredAt: '2025-01-02T09:30',
  childId: '9',
  childVersion: '2',
  consentId: '10',
  targetCampaignId: '12',
  sourceVersion: '3',
  targetVersion: '4',
  noOutstanding: true,
};
const common = { expectedVersion: 5, reason };
const bank = { bankReference: 'TXN-123', bankOccurredAt: '2025-01-02T09:30:00' };
describe('donation financial payloads match all native commands', () => {
  const cases: [FinancialAction, object][] = [
    [
      'review',
      {
        ...common,
        decision: 'CONFIRM_RECEIPT',
        amount: 100000,
        proofId: 8,
        ...bank,
        mismatchConsentId: 10,
      },
    ],
    ['request-refund', { ...common, amount: 100000 }],
    [
      'review-refund',
      { ...common, expectedRequestVersion: 2, decision: 'APPROVE', amount: 100000 },
    ],
    ['withdraw-refund', { ...common, expectedRequestVersion: 2 }],
    ['release-refund', { ...common, expectedRequestVersion: 2, noOutstandingTransfer: true }],
    [
      'record-refund',
      { ...common, expectedRequestVersion: 2, amount: 100000, proofId: 8, ...bank },
    ],
    ['open-issue', common],
    ['review-issue', { ...common, state: 'UNDER_REVIEW' }],
    ['amount-consent', { ...common, amount: 100000, ...bank }],
    ['adjust', { ...common, correctedAmount: 100000, proofId: 8, mismatchConsentId: 10 }],
    ['disposition', { ...common, choice: 'REFUND' }],
  ];
  it.each(cases)('constructs only supported fields for %s', (action, expected) => {
    expect(buildFinancialBody(action, 5, draft)).toEqual(expected);
  });
  it('omits stale bank fields when owner rejects a claim', () => {
    expect(buildFinancialBody('review', 5, { ...draft, decision: 'REJECT_CLAIM' })).toEqual({
      ...common,
      decision: 'REJECT_CLAIM',
    });
  });
  it('omits amount when owner rejects a refund', () => {
    expect(buildFinancialBody('review-refund', 5, { ...draft, decision: 'REJECT' })).toEqual({
      ...common,
      expectedRequestVersion: 2,
      decision: 'REJECT',
    });
  });
  it('includes source/target versions only for change of purpose', () => {
    expect(buildFinancialBody('disposition', 5, { ...draft, decision: 'CHANGE_PURPOSE' })).toEqual({
      ...common,
      choice: 'CHANGE_PURPOSE',
      amount: 100000,
      targetCampaignId: 12,
      expectedCampaignVersion: 3,
      expectedTargetCampaignVersion: 4,
    });
  });
  it.each(['amount-consent', 'adjust'] as const)('accepts zero for %s', (action) => {
    const body = buildFinancialBody(action, 5, { ...draft, amount: '0' });
    expect(body[action === 'adjust' ? 'correctedAmount' : 'amount']).toBe(0);
  });
  it('does not allow release without explicit outstanding-transfer confirmation', () => {
    expect(() =>
      buildFinancialBody('release-refund', 5, { ...draft, noOutstanding: false }),
    ).toThrow('Cần xác nhận');
  });
  it.each(['', 'a\nb', 'a'.repeat(2001)])('rejects invalid reason %j', (value) => {
    expect(() => buildFinancialBody('open-issue', 5, { ...draft, reason: value })).toThrow();
  });
  it.each([' TXN', 'TXN ', 'TXN\u0000', 'x'.repeat(129)])(
    'does not normalize opaque bank reference %j',
    (value) => {
      expect(() =>
        buildFinancialBody('amount-consent', 5, { ...draft, bankReference: value }),
      ).toThrow();
    },
  );
  it('rejects future bank time and invalid expectedVersion', () => {
    expect(() =>
      buildFinancialBody('review', 5, { ...draft, bankOccurredAt: '9999-01-01T00:00' }),
    ).toThrow('tương lai');
    expect(() => buildFinancialBody('open-issue', -1, draft)).toThrow();
  });
});

describe('native donation primitives and response edge cases', () => {
  it.each(['0', '-1', '1.2', ' 200 ', '1e5', '1000000000000', '9007199254740993'])(
    'rejects invalid money %j',
    (value) => expect(() => parseMoney(value)).toThrow(),
  );
  it('keeps exact integer VND without rounding', () => {
    expect(parseMoney('999999999999')).toBe(999999999999);
    expect(parseMoney('0', true)).toBe(0);
  });
  it('normalizes minute input to strict seconds without adding Z/offset', () => {
    expect(localTime('2026-10-20T09:30')).toBe('2026-10-20T09:30:00');
    expect(localTime('2024-02-29T09:30:15')).toBe('2024-02-29T09:30:15');
  });
  it.each([
    '2025-02-29T09:30',
    '2026-02-31T09:30',
    '2026-13-01T09:30',
    '2026-01-01T24:00',
    '2026-01-01T09:30Z',
    '2026-01-01T09:30:00.000',
  ])('rejects invalid server local time %j', (value) => expect(() => localTime(value)).toThrow());
  it('rejects unsafe IDs and negative/string versions', () => {
    expect(() => inputId('0')).toThrow();
    expect(() => inputId('9007199254740992')).toThrow();
    expect(() => inputVersion('-1')).toThrow();
    expect(inputVersion('0')).toBe(0);
  });
  it('accepts legacy nullable fields without fabricating zero amounts or campaign', () => {
    const value = donationSchema.parse({
      id: 1,
      clanId: 2,
      campaignId: null,
      version: 0,
      origin: 'LEGACY_UNRECONCILED',
      status: null,
      declaredAmount: 100000,
      confirmedAmount: null,
      refundedAmount: null,
      reservedRefundAmount: null,
      allocatedAmount: null,
      refundState: null,
      refundDue: false,
    });
    expect(value.confirmedAmount).toBeNull();
    expect(value.campaignId).toBeNull();
    expect(moneyLabel(value.confirmedAmount)).toBe('Chưa có số liệu');
  });
  it('accepts redacted campaign lifecycle results', () => {
    expect(
      campaignSchema.parse({
        id: 1,
        clanId: 2,
        version: 4,
        status: 'CLOSED',
        name: null,
        currency: null,
      }).name,
    ).toBeNull();
  });
  it('uses SENT/read backend notification states, not invented UNREAD', () => {
    const value = {
      id: 1,
      donationId: 2,
      kind: 'CONFIRM_RECEIPT',
      title: 'Donation update',
      status: 'SENT',
      createdAt: '2026-10-19T10:00:00',
    };
    expect(noticeSchema.parse(value).status).toBe('SENT');
    expect(noticeSchema.safeParse({ ...value, status: 'UNREAD' }).success).toBe(false);
  });
  it('accepts campaign notices without a receipt and rejects ambiguous targets', () => {
    const value = {
      id: 1,
      clanId: 4,
      campaignId: 8,
      kind: 'CAMPAIGN_OPENED',
      title: 'New donation campaign',
      status: 'SENT',
      createdAt: '2026-12-07T10:00:00',
    };
    expect(noticeSchema.parse(value).campaignId).toBe(8);
    expect(noticeSchema.safeParse({ ...value, donationId: 9 }).success).toBe(false);
    expect(noticeSchema.safeParse({ ...value, clanId: undefined }).success).toBe(false);
  });
  it('rejects malformed financial success rather than claiming completion', () => {
    expect(commandSchema.safeParse({ donation: { id: 1 }, entry: null }).success).toBe(false);
  });
});

const campaignDraft: CampaignDraft = {
  name: 'Quỹ học bổng',
  purpose: '',
  cancellationRules: '',
  supportContact: '',
  eventId: '',
  fundAccountId: '',
  fundVersion: '',
  targetAmount: '',
  opensAt: '',
  closesAt: '',
};
describe('campaign draft/patch rules', () => {
  it('rejects an expired end date only when starting a new campaign', () => {
    const oldDates = { opensAt: '2020-01-01T08:00', closesAt: '2020-01-02T08:00' };
    expect(() => buildCampaignBody({ ...campaignDraft, ...oldDates }, null)).toThrow(
      'Ngày kết thúc đợt quyên góp mới phải ở tương lai.',
    );
    const current = campaignSchema.parse({
      id: 1,
      clanId: 2,
      version: 3,
      status: 'DRAFT',
      name: campaignDraft.name,
      currency: 'VND',
      opensAt: '2020-01-01T08:00:00',
      closesAt: '2020-01-02T08:00:00',
    });
    expect(
      buildCampaignBody({ ...campaignDraft, ...oldDates, name: 'Tên đã sửa' }, current),
    ).toEqual({ name: 'Tên đã sửa', expectedVersion: 3 });
  });
  it('allows DRAFT before configuring a fund or opening information', () => {
    expect(buildCampaignBody(campaignDraft, null)).toMatchObject({
      name: 'Quỹ học bổng',
      currency: 'VND',
    });
    expect(buildCampaignBody(campaignDraft, null)).not.toHaveProperty('fundAccountId');
  });
  it('requires fund snapshot version only when selecting a fund', () => {
    expect(() => buildCampaignBody({ ...campaignDraft, fundAccountId: '5' }, null)).toThrow();
    expect(
      buildCampaignBody({ ...campaignDraft, fundAccountId: '5', fundVersion: '0' }, null),
    ).toMatchObject({ fundAccountId: 5, expectedFundAccountVersion: 0 });
  });
  it('PATCHes only changed draft fields, preserving immutable snapshot and full seconds', () => {
    const current = campaignSchema.parse({
      id: 1,
      clanId: 2,
      version: 3,
      status: 'DRAFT',
      name: campaignDraft.name,
      currency: 'VND',
      opensAt: '2026-10-20T09:30:15',
    });
    expect(
      buildCampaignBody(
        { ...campaignDraft, supportContact: 'hotro@example.test', opensAt: '2026-10-20T09:30:15' },
        current,
      ),
    ).toEqual({ expectedVersion: 3, supportContact: 'hotro@example.test' });
  });
  it.each(['OPEN', 'CLOSED'] as const)('sends only supportContact for %s campaign', (status) => {
    const current = campaignSchema.parse({
      id: 1,
      clanId: 2,
      version: 3,
      status,
      name: 'Quỹ',
      currency: 'VND',
    });
    expect(
      buildCampaignBody(
        { ...campaignDraft, supportContact: 'Hotline', targetAmount: '1000' },
        current,
      ),
    ).toEqual({ expectedVersion: 3, supportContact: 'Hotline' });
  });
  it('rejects editing cancelled campaigns or invalid date order', () => {
    const current = campaignSchema.parse({
      id: 1,
      clanId: 2,
      version: 3,
      status: 'CANCELLED',
      name: 'Quỹ',
      currency: 'VND',
    });
    expect(() => buildCampaignBody(campaignDraft, current)).toThrow('đã hủy');
    expect(() =>
      buildCampaignBody({ ...campaignDraft, closesAt: '2026-10-20T09:30' }, null),
    ).toThrow('kết thúc');
  });
});
