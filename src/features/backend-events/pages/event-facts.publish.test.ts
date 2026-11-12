import { describe, expect, it } from 'vitest';
import { publishHiddenReason } from './event-facts';

const shown = { visibility: 'MEMBERS_ONLY' as const, archived: false };

describe('who will not see a published event', () => {
  it('says nothing when the profile and place are visible to members, or not known yet', () => {
    expect(publishHiddenReason(shown, { visibility: 'MEMBERS_ONLY' })).toBeNull();
    expect(publishHiddenReason(shown, { visibility: 'PUBLIC' })).toBeNull();
    expect(publishHiddenReason(undefined, undefined)).toBeNull();
  });

  it('names a hidden or archived profile and a place kept for the owner', () => {
    expect(publishHiddenReason({ ...shown, visibility: 'RESTRICTED' }, undefined)).toBe(
      'Sự kiện này gắn với hồ sơ chỉ quản trị viên xem nên thành viên khác sẽ không thấy và không nhận lời nhắc.',
    );
    expect(
      publishHiddenReason({ visibility: 'RESTRICTED', archived: true }, { visibility: 'PRIVATE' }),
    ).toBe(
      'Sự kiện này gắn với hồ sơ đang lưu trữ và ở địa điểm chỉ chủ dòng họ xem nên thành viên khác sẽ không thấy và không nhận lời nhắc.',
    );
  });
});
