import { formatServerDateTime } from '@/features/backend-clan/model';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import type { Campaign, Donation, FundAccount } from '../model';

export type CampaignArt = 'heritage' | 'education' | 'gathering';

/** Decorative artwork only: learning, ancestral places, or gatherings. */
export function campaignArt(campaign: Pick<Campaign, 'name' | 'purpose'>): CampaignArt {
  const text = foldVietnamese(`${campaign.name ?? ''} ${campaign.purpose ?? ''}`);
  if (/hoc|khuyen|truong|sach/.test(text)) return 'education';
  if (/tu duong|nha tho|mo |lang mo|xay|tu sua|trung tu|bia/.test(text)) return 'heritage';
  return 'gathering';
}

const day = (value?: string | null) => formatServerDateTime(value)?.split(' · ')[0];

export function campaignPeriod(campaign: Pick<Campaign, 'opensAt' | 'closesAt'>) {
  const from = day(campaign.opensAt);
  const to = day(campaign.closesAt);
  if (from && to) return `${from} – ${to}`;
  if (from) return `Từ ${from}`;
  if (to) return `Đến ${to}`;
  return 'Chưa đặt thời gian';
}

/** What the server needs before a draft can open, in the owner's words. */
export function openingGaps(campaign: Campaign, funds: FundAccount[] | undefined, now: string) {
  const gaps: string[] = [];
  if (!campaign.purpose) gaps.push('Mục đích của đợt đóng góp');
  if (!campaign.cancellationRules) gaps.push('Cách xử lý nếu đợt bị hủy');
  if (!campaign.supportContact) gaps.push('Người liên hệ hỗ trợ');
  if (!campaign.opensAt) gaps.push('Thời điểm bắt đầu');
  if (campaign.closesAt && campaign.closesAt.slice(0, 19) <= now)
    gaps.push('Thời điểm kết thúc phải ở tương lai');
  if (!campaign.fundAccountVersionId) gaps.push('Tài khoản nhận đóng góp');
  else if (funds) {
    // The campaign keeps a snapshot; the account must still be on and unchanged since then.
    const fund = funds.find((item) => item.snapshotId === campaign.fundAccountVersionId);
    if (fund && !fund.enabled) gaps.push('Tài khoản nhận đang tạm ngưng');
    else if (!fund) gaps.push('Tài khoản nhận đã đổi thông tin — hãy chọn lại');
  }
  return gaps;
}

export const donationTone: Record<NonNullable<Donation['status']>, string> = {
  PENDING: 'reported',
  SUCCESS: 'confirmed',
  FAILED: 'rejected',
  REFUNDED: 'cancelled',
};

export const donationStatusText: Record<NonNullable<Donation['status']>, string> = {
  PENDING: 'Chờ đối chiếu',
  SUCCESS: 'Đã xác nhận',
  FAILED: 'Không được ghi nhận',
  REFUNDED: 'Đã hoàn tiền',
};

export function donationLabel(donation: Pick<Donation, 'origin' | 'status'>) {
  if (donation.origin === 'LEGACY_UNRECONCILED') return 'Dữ liệu cũ, chưa đối chiếu';
  return donation.status ? donationStatusText[donation.status] : 'Đang cập nhật';
}

/** Where a campaign stands right now, including an opened one that has not started or has ended. */
export type CampaignPhase = 'draft' | 'upcoming' | 'open' | 'ended' | 'closed' | 'cancelled';
export function campaignPhase(
  campaign: Pick<Campaign, 'status' | 'opensAt' | 'closesAt'>,
  now: string,
): CampaignPhase {
  if (campaign.status === 'DRAFT') return 'draft';
  if (campaign.status === 'CANCELLED') return 'cancelled';
  if (campaign.status === 'CLOSED') return 'closed';
  if (campaign.opensAt && campaign.opensAt.slice(0, 19) > now) return 'upcoming';
  if (campaign.closesAt && campaign.closesAt.slice(0, 19) <= now) return 'ended';
  return 'open';
}
export const phaseLabels: Record<CampaignPhase, string> = {
  draft: 'Bản nháp',
  upcoming: 'Sắp mở',
  open: 'Đang tiếp nhận',
  ended: 'Hết thời gian nhận',
  closed: 'Đã khép lại',
  cancelled: 'Đã hủy',
};
/** Reuses the Stitch status chip colours. */
export const phaseTone: Record<CampaignPhase, string> = {
  draft: 'draft',
  upcoming: 'reported',
  open: 'confirmed',
  ended: 'cancelled',
  closed: 'cancelled',
  cancelled: 'rejected',
};

export function percent(part: number | undefined, whole: number | null | undefined) {
  if (!whole || !part) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}

/**
 * Donation inbox items carry an action code and an English title from the server; the person
 * reads what happened to their contribution instead.
 */
const noticeTexts: Record<string, string> = {
  CREATE_DONATION: 'Có đăng ký đóng góp mới cần đối chiếu',
  CONFIRM_RECEIPT: 'Khoản đóng góp đã được xác nhận',
  REJECT_CLAIM: 'Khoản đóng góp chưa được ghi nhận',
  UNDER_REVIEW: 'Khoản đóng góp đang được đối chiếu',
  REQUEST_REFUND: 'Có yêu cầu hoàn tiền',
  APPROVE_REFUND: 'Yêu cầu hoàn tiền đã được chấp thuận',
  REJECT_REFUND: 'Yêu cầu hoàn tiền chưa được chấp thuận',
  WITHDRAW_REFUND: 'Yêu cầu hoàn tiền đã được rút lại',
  RELEASE_REFUND: 'Yêu cầu hoàn tiền đã được đóng lại',
  REFUND_TRANSFER: 'Tiền hoàn đã được chuyển',
  OPEN_ISSUE: 'Có thắc mắc mới về khoản đóng góp',
  REVIEW_ISSUE: 'Thắc mắc về khoản đóng góp đã được trả lời',
  AMOUNT_CONSENT: 'Có xác nhận về số tiền thực nhận',
  ADJUST: 'Khoản đóng góp đã được điều chỉnh',
  DISPOSITION: 'Có lựa chọn mới về cách dùng khoản đóng góp',
  CHANGE_PURPOSE: 'Có lựa chọn mới về cách dùng khoản đóng góp',
  REFUND_CHOICE: 'Người đóng góp đã chọn nhận lại tiền',
  CAMPAIGN_CANCELLED: 'Đợt đóng góp bạn tham gia đã hủy',
};
export function noticeText(kind: string) {
  return noticeTexts[kind] ?? 'Có cập nhật về khoản đóng góp';
}

/** “0071000123456” → “0071 0001 23456” for easier reading aloud; never leaves one digit alone. */
export function groupDigits(value?: string | null) {
  if (!value) return '';
  if (!/^\d{8,}$/.test(value)) return value;
  const parts = value.match(/\d{1,4}/g) ?? [value];
  const tail = parts.at(-1);
  if (parts.length > 1 && tail?.length === 1) parts.splice(-2, 2, `${parts.at(-2)}${tail}`);
  return parts.join(' ');
}
