import { describe, expect, it } from 'vitest';
import type { Campaign, FundAccount } from '../model';
import {
  campaignArt,
  campaignPeriod,
  campaignPhase,
  donationLabel,
  groupDigits,
  noticeText,
  openingGaps,
  percent,
} from './donation-text';

const now = '2026-10-21T10:00:00';
const draft: Campaign = {
  id: 1,
  clanId: 3,
  version: 2,
  status: 'DRAFT',
  name: 'Quỹ khuyến học 2026',
  purpose: 'Học bổng cho con cháu',
  cancellationRules: 'Hoàn lại trong 30 ngày',
  supportContact: 'Ban liên lạc',
  currency: 'VND',
  targetAmount: 50_000_000,
  eventId: null,
  fundAccountVersionId: 7,
  fundAccountVersion: 0,
  opensAt: '2026-10-21T08:00:00',
  closesAt: null,
  openedAt: null,
  closedAt: null,
  cancelledAt: null,
  cancelReason: null,
};
const fund: FundAccount = {
  id: 1,
  clanId: 3,
  version: 0,
  enabled: true,
  snapshotId: 7,
  bankSource: 'Ngân hàng thử',
  accountNumber: '0071000123456',
  holderName: 'LE DINH QUANG',
  verificationBasis: 'OWNER_DECLARED_NOT_BANK_VERIFIED',
  createdAt: '2026-10-21T09:00:00',
};

describe('donation wording', () => {
  it('names where a campaign stands right now', () => {
    expect(campaignPhase(draft, now)).toBe('draft');
    expect(campaignPhase({ ...draft, status: 'OPEN' }, now)).toBe('open');
    expect(campaignPhase({ ...draft, status: 'OPEN', opensAt: '2026-11-01T08:00:00' }, now)).toBe(
      'upcoming',
    );
    expect(campaignPhase({ ...draft, status: 'OPEN', closesAt: '2026-10-21T09:59:59' }, now)).toBe(
      'ended',
    );
    expect(campaignPhase({ ...draft, status: 'CANCELLED' }, now)).toBe('cancelled');
  });

  it('lists what still blocks opening, in plain words', () => {
    expect(openingGaps(draft, [fund], now)).toEqual([]);
    expect(
      openingGaps(
        { ...draft, purpose: null, opensAt: null, fundAccountVersionId: null },
        [fund],
        now,
      ),
    ).toEqual(['Mục đích của đợt đóng góp', 'Thời điểm bắt đầu', 'Tài khoản nhận đóng góp']);
    expect(openingGaps(draft, [{ ...fund, enabled: false }], now)).toEqual([
      'Tài khoản nhận đang tạm ngưng',
    ]);
    expect(openingGaps(draft, [{ ...fund, snapshotId: 8, version: 1 }], now)).toEqual([
      'Tài khoản nhận đã đổi thông tin — hãy chọn lại',
    ]);
  });

  it('formats amounts, periods and account numbers for reading', () => {
    expect(groupDigits('0071000123456')).toBe('0071 0001 23456');
    expect(groupDigits('12345678')).toBe('1234 5678');
    expect(groupDigits('000-TRINH-DIEN')).toBe('000-TRINH-DIEN');
    expect(percent(25_000_000, 50_000_000)).toBe(50);
    expect(percent(80, 50)).toBe(100);
    expect(percent(10, null)).toBe(0);
    expect(campaignPeriod({ opensAt: '2026-10-21T08:00:00', closesAt: null })).toBe(
      'Từ 21/10/2026',
    );
    expect(campaignPeriod({ opensAt: null, closesAt: null })).toBe('Chưa đặt thời gian');
    expect(campaignArt(draft)).toBe('education');
    expect(donationLabel({ origin: 'MVP_RECORDED', status: 'PENDING' })).toBe('Chờ đối chiếu');
    expect(donationLabel({ origin: 'LEGACY_UNRECONCILED', status: 'SUCCESS' })).toMatch(/cũ/);
  });
  it('reads donation inbox codes as plain sentences, never the raw code', () => {
    expect(noticeText('CONFIRM_RECEIPT')).toBe('Khoản đóng góp đã được xác nhận');
    expect(noticeText('CAMPAIGN_CANCELLED')).toMatch(/đã hủy/);
    expect(noticeText('SOMETHING_NEW')).toBe('Có cập nhật về khoản đóng góp');
  });
});
