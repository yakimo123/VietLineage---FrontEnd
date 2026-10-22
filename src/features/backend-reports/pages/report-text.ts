import { z } from 'zod';
import type { ReportDetail, reportTarget } from '../model';

export type ReportTarget = z.infer<typeof reportTarget>;
export type TargetType = ReportTarget['type'];
export type ReportStatus = 'PENDING' | 'REVIEWING' | 'RESOLVED' | 'REJECTED';
export type Availability =
  'AVAILABLE' | 'INDEPENDENT_REVIEW_REQUIRED' | 'TARGET_UNAVAILABLE' | 'REVIEW_UNAVAILABLE';

export const targetTexts: Record<TargetType, string> = {
  FAMILY_MEMBER: 'Hồ sơ gia phả',
  FAMILY_RELATIONSHIP: 'Quan hệ gia phả',
  CLAN_WEBSITE: 'Trang dòng họ',
  POST: 'Bài viết',
};

export const reasonTexts: Record<string, string> = {
  CONTENT_INACCURACY: 'Nội dung chưa chính xác',
  PRIVACY_CONCERN: 'Ảnh hưởng quyền riêng tư',
  INAPPROPRIATE_CONTENT: 'Nội dung không phù hợp',
  PROFILE_INACCURACY: 'Thông tin hồ sơ chưa đúng',
  DUPLICATE_PROFILE: 'Hồ sơ bị trùng',
  RELATIONSHIP_INACCURACY: 'Quan hệ ghi chưa đúng',
  INVALID_RELATIONSHIP: 'Quan hệ không tồn tại',
  OTHER: 'Lý do khác',
};

/** Reasons the server accepts for each kind of subject, in the order people look for them. */
export function reasonsFor(type: TargetType) {
  if (type === 'FAMILY_MEMBER')
    return ['PROFILE_INACCURACY', 'DUPLICATE_PROFILE', 'PRIVACY_CONCERN', 'OTHER'];
  if (type === 'FAMILY_RELATIONSHIP')
    return ['RELATIONSHIP_INACCURACY', 'INVALID_RELATIONSHIP', 'PRIVACY_CONCERN', 'OTHER'];
  return ['CONTENT_INACCURACY', 'PRIVACY_CONCERN', 'INAPPROPRIATE_CONTENT', 'OTHER'];
}

export const statusTexts: Record<ReportStatus, string> = {
  PENDING: 'Chờ xem xét',
  REVIEWING: 'Đang xem xét',
  RESOLVED: 'Đã điều chỉnh',
  REJECTED: 'Không điều chỉnh',
};
export const statusTones: Record<ReportStatus, 'gold' | 'green' | 'neutral'> = {
  PENDING: 'gold',
  REVIEWING: 'gold',
  RESOLVED: 'green',
  REJECTED: 'neutral',
};

export const outcomeTexts: Record<string, string> = {
  ACTION_VERIFIED: 'Thông tin đã được điều chỉnh theo phản ánh.',
  NOT_SUBSTANTIATED: 'Chưa đủ căn cứ để điều chỉnh.',
  NO_VIOLATION: 'Đã kiểm tra, thông tin hiện tại vẫn đúng.',
  INSUFFICIENT_INFORMATION: 'Cần thêm thông tin để xem xét.',
};
/** Outcomes an owner can record without a verified change (closing the report). */
export const closingOutcomes = ['NO_VIOLATION', 'NOT_SUBSTANTIATED', 'INSUFFICIENT_INFORMATION'];

/** Why a report cannot be looked at right now, worded for the person reading the card. */
export function availabilityNote(value: Availability, reader: 'reporter' | 'owner') {
  if (value === 'INDEPENDENT_REVIEW_REQUIRED')
    return reader === 'owner'
      ? 'Phản ánh này cần người kiểm duyệt độc lập nên nội dung được giữ kín với quản trị viên. Phần kiểm duyệt độc lập đang hoàn thiện.'
      : 'Phản ánh sẽ do người kiểm duyệt độc lập xem xét. Phần kiểm duyệt độc lập đang hoàn thiện.';
  if (value === 'TARGET_UNAVAILABLE')
    return 'Nội dung được phản ánh không còn hiển thị (có thể đã được xóa hoặc ẩn).';
  if (value === 'REVIEW_UNAVAILABLE')
    return 'Quản trị viên dòng họ đang tạm ngưng nên phản ánh sẽ được xem xét sau.';
  return null;
}

/**
 * Why the report in the review dialog can no longer take this step, once it has been read
 * again. A "not adjusted" conclusion must describe the content as it was when review started.
 */
export function reviewBlocker(report: ReportDetail, mode: 'start' | 'conclude', userId: string) {
  if (report.reviewAvailability !== 'AVAILABLE')
    return availabilityNote(report.reviewAvailability, 'owner') ?? 'Phản ánh này chưa thể xem xét.';
  if (mode === 'start')
    return report.status === 'PENDING' ? null : 'Phản ánh này đã có người nhận xem xét.';
  if (report.status !== 'REVIEWING' || String(report.review?.reviewerId) !== userId)
    return 'Phản ánh này đã được kết luận hoặc không còn do bạn xem xét.';
  const review = report.review;
  if (
    review?.reviewedTargetVersion != null &&
    review.reviewedTargetVersion !== review.currentTargetVersion
  )
    return 'Nội dung được phản ánh đã thay đổi sau khi bạn nhận xem xét, nên không thể ghi kết luận “không điều chỉnh”. Ghi nhận “đã điều chỉnh theo phản ánh” đang hoàn thiện.';
  return null;
}

export const descriptionLimits = { min: 10, max: 4000 } as const;
export function descriptionProblem(value: string) {
  const length = value.trim().length;
  if (length < descriptionLimits.min) return 'Mô tả ít nhất 10 ký tự để quản trị viên hiểu rõ.';
  if (length > descriptionLimits.max) return 'Mô tả tối đa 4.000 ký tự.';
  return null;
}

/** Statuses that still wait for someone, used for “đang chờ” counts. */
export const isOpen = (status: string) => status === 'PENDING' || status === 'REVIEWING';
