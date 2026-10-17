import { describe, expect, it } from 'vitest';
import { memberDraftChanged, memberDraftSnapshot } from './member-draft-state';

describe('member unsaved draft snapshots', () => {
  it('normalizes optional relationship and draft values without ignoring whitespace edits', () => {
    const saved = memberDraftSnapshot({ fullName: 'Nguyễn Đình An', spouseId: undefined });
    expect(
      memberDraftChanged(memberDraftSnapshot({ fullName: 'Nguyễn Đình An', spouseId: '' }), saved),
    ).toBe(false);
    expect(memberDraftChanged(memberDraftSnapshot({ fullName: 'Nguyễn Đình An ' }), saved)).toBe(
      true,
    );
  });

  it('tracks every RHF value, including a spouse selection made through a custom control', () => {
    const saved = memberDraftSnapshot({});
    for (const field of [
      'fullName',
      'birthDate',
      'deathDate',
      'generation',
      'hometown',
      'occupation',
      'biography',
      'fatherId',
      'motherId',
      'spouseId',
    ] as const) {
      expect(memberDraftChanged(memberDraftSnapshot({ [field]: 'new value' }), saved)).toBe(true);
    }
    expect(memberDraftChanged(memberDraftSnapshot({ gender: 'other' }), saved)).toBe(true);
  });

  it('tracks portrait, visibility, reason and evidence changes outside RHF', () => {
    const saved = memberDraftSnapshot({});
    for (const extras of [
      { portraitDataUrl: 'data:image/png;base64,AAAA' },
      { familyVisibility: 'private' as const },
      { reason: 'Đối chiếu hồ sơ gia đình' },
      { evidenceName: 'minh-chung.pdf' },
    ]) {
      expect(memberDraftChanged(memberDraftSnapshot({}, extras), saved)).toBe(true);
    }
  });

  it('becomes clean after a saved snapshot and rearms on the next change', () => {
    const persisted = memberDraftSnapshot(
      { fullName: 'Hồ sơ chưa gửi duyệt' },
      { reason: 'Lý do đã lưu nháp', portraitDataUrl: 'data:image/png;base64,AAAA' },
    );
    expect(memberDraftChanged({ ...persisted }, persisted)).toBe(false);
    expect(memberDraftChanged({ ...persisted, reason: 'Lý do mới chưa lưu' }, persisted)).toBe(
      true,
    );
    expect(memberDraftChanged({ ...persisted, portraitDataUrl: '' }, persisted)).toBe(true);
  });
});
