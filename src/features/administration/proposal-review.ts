import type { MemberProposal, NewMember } from '@/features/members/types';
import type { ChangeProposal } from './types';

/** Compare raw values before formatting so replaced portraits still appear as changes. */
export function toReviewProposal(proposal: MemberProposal): ChangeProposal {
  const previous = proposal.before;
  const fields = (
    [
      ['Họ và tên', 'fullName'],
      ['Ngày sinh', 'birthDate'],
      ['Giới tính', 'gender'],
      ['Ngày mất', 'deathDate'],
      ['Quê quán', 'hometown'],
      ['Nghề nghiệp', 'occupation'],
      ['Tiểu sử', 'biography'],
      ['Đời thứ', 'generation'],
      ['Mã thân phụ', 'fatherId'],
      ['Mã thân mẫu', 'motherId'],
      ['Mã hôn phối', 'spouseId'],
      ['Phạm vi hồ sơ', 'familyVisibility'],
      ['Ảnh chân dung', 'portraitDataUrl'],
    ] as const
  )
    .filter(([, key]) => !previous || previous[key] !== proposal.input[key])
    .map(([label, key]) => ({
      label,
      before: previous ? reviewFieldValue(key, previous[key]) : 'Chưa lưu bản đối chiếu',
      after:
        key === 'portraitDataUrl' && proposal.input[key]
          ? 'Ảnh chân dung mới được đề xuất'
          : reviewFieldValue(key, proposal.input[key]),
    }));
  return {
    id: proposal.id,
    memberId: proposal.memberId,
    target: proposal.memberName,
    sender: proposal.submittedBy?.fullName ?? 'Chưa ghi nhận người gửi',
    senderId: proposal.submittedBy?.id,
    type: 'profile',
    impact: fields.some((field) =>
      ['Mã thân phụ', 'Mã thân mẫu', 'Mã hôn phối', 'Đời thứ'].includes(field.label),
    )
      ? 'tree'
      : 'profile',
    createdAt: proposal.submittedAt,
    description: proposal.reason,
    fields,
    evidence: '',
    evidenceDescription:
      'Đề xuất này chưa có tệp minh chứng đính kèm. Không suy diễn là hồ sơ đã được xác minh.',
    status: proposal.status,
    reviewer: proposal.reviewedBy?.fullName,
    reviewedAt: proposal.reviewedAt,
    reason: proposal.reviewNote,
  };
}

function reviewFieldValue(key: keyof NewMember, value: NewMember[keyof NewMember]) {
  if (value === undefined || value === '') return 'Chưa bổ sung';
  if (key === 'portraitDataUrl') return 'Có ảnh chân dung';
  if (key === 'gender') return value === 'male' ? 'Nam' : value === 'female' ? 'Nữ' : 'Khác';
  if (key === 'familyVisibility') return value === 'private' ? 'Riêng tư' : 'Trong dòng họ';
  return String(value);
}
