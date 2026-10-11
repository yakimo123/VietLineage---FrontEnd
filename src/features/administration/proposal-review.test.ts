import { describe, expect, it } from 'vitest';
import { membersFixture } from '@/features/members/data';
import type { MemberProposal } from '@/features/members/types';
import { toReviewProposal } from './proposal-review';

function proposalFixture(): MemberProposal {
  const { id, ...member } = membersFixture.find((entry) => entry.id === 'an')!;
  return {
    id: 'proposal-test',
    memberId: id,
    memberName: member.fullName,
    input: { ...member },
    before: { ...member },
    reason: 'Đối chiếu thông tin với phả ký gia đình.',
    status: 'pending',
    submittedAt: '2026-10-11T00:00:00.000Z',
    submittedBy: { id: 'sender-a', fullName: 'Người gửi' },
  };
}

describe('member proposal review projection', () => {
  it('includes gender, death date and privacy changes with readable values', () => {
    const proposal = proposalFixture();
    proposal.input = {
      ...proposal.input,
      gender: 'female',
      deathDate: '2025-05-20',
      familyVisibility: 'private',
    };
    const review = toReviewProposal(proposal);
    expect(review.senderId).toBe('sender-a');
    expect(review.fields).toEqual([
      { label: 'Giới tính', before: 'Nam', after: 'Nữ' },
      { label: 'Ngày mất', before: 'Chưa bổ sung', after: '2025-05-20' },
      { label: 'Phạm vi hồ sơ', before: 'Chưa bổ sung', after: 'Riêng tư' },
    ]);
  });

  it('shows a replaced portrait without printing base64 data into the audit table', () => {
    const proposal = proposalFixture();
    proposal.before!.portraitDataUrl = 'data:image/png;base64,YQ==';
    proposal.input.portraitDataUrl = 'data:image/png;base64,Yg==';
    const review = toReviewProposal(proposal);
    expect(review.fields).toEqual([
      {
        label: 'Ảnh chân dung',
        before: 'Có ảnh chân dung',
        after: 'Ảnh chân dung mới được đề xuất',
      },
    ]);
    expect(JSON.stringify(review)).not.toContain('base64');
  });

  it('marks lineage changes as tree-impacting and does not invent evidence', () => {
    const proposal = proposalFixture();
    proposal.input.generation += 1;
    const review = toReviewProposal(proposal);
    expect(review.impact).toBe('tree');
    expect(review.evidence).toBe('');
    expect(review.evidenceDescription).toContain('chưa có tệp minh chứng');
  });
});
