import { afterEach, describe, expect, it, vi } from 'vitest';
import { membersFixture } from './data';
import { createMemberSchema, memberDraftSchema } from './schema';

const base = {
  fullName: 'Nguyễn Đình Bình',
  gender: 'male',
  birthDate: '2000-01-01',
  deathDate: '',
  generation: '3',
  hometown: 'Đà Nẵng',
  occupation: '',
  biography: '',
  fatherId: 'hung',
  motherId: 'mai',
};

describe('thêm thành viên vào gia phả demo', () => {
  const schema = createMemberSchema(membersFixture);

  it('chấp nhận hồ sơ có cha mẹ và đời nhất quán', () => {
    expect(schema.safeParse(base).success).toBe(true);
  });

  it('báo lỗi khi đời của con không liền sau đời cha mẹ', () => {
    const result = schema.safeParse({ ...base, generation: '4' });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.some((issue) => issue.path.includes('generation'))).toBe(true);
  });

  it('báo lỗi khi ngày mất trước ngày sinh', () => {
    const result = schema.safeParse({ ...base, deathDate: '1999-12-31' });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.some((issue) => issue.path.includes('deathDate'))).toBe(true);
  });

  it('rejects swapped parent roles at validation instead of relying only on select options', () => {
    const result = schema.safeParse({ ...base, fatherId: 'mai', motherId: 'hung' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes('fatherId'))).toBe(true);
      expect(result.error.issues.some((issue) => issue.path.includes('motherId'))).toBe(true);
    }
  });
});

describe('chỉnh sửa quan hệ gia phả', () => {
  it('không cho chọn bản thân hoặc hậu duệ làm cha mẹ', () => {
    const member = membersFixture.find((item) => item.id === 'hung')!;
    const input = {
      ...member,
      generation: String(member.generation),
      deathDate: '',
      fatherId: 'an',
      motherId: '',
    };
    const result = createMemberSchema(membersFixture, 'hung').safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.some((issue) => issue.message.includes('vòng lặp'))).toBe(true);
  });
  it('không làm sai đời hiện tại của con khi sửa đời cha mẹ', () => {
    const member = membersFixture.find((item) => item.id === 'hung')!;
    const result = createMemberSchema(membersFixture, 'hung').safeParse({
      ...member,
      generation: '4',
      deathDate: '',
      fatherId: '',
      motherId: '',
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(
        result.error.issues.some((issue) => issue.message.includes('tương thích với con')),
      ).toBe(true);
  });

  it('does not silently contradict an existing father role when changing profile gender', () => {
    const member = membersFixture.find((item) => item.id === 'hung')!;
    const result = createMemberSchema(membersFixture, 'hung').safeParse({
      ...member,
      gender: 'female',
      generation: String(member.generation),
      deathDate: '',
      fatherId: member.fatherId ?? '',
      motherId: member.motherId ?? '',
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.some((issue) => issue.path.includes('gender'))).toBe(true);
  });
});

describe('member calendar-date limits', () => {
  afterEach(() => vi.useRealTimers());

  it('accepts the local current calendar day shortly after midnight, never tomorrow', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 12, 0, 30));
    const schema = createMemberSchema([]);
    const newborn = { ...base, birthDate: '2026-10-12', fatherId: '', motherId: '' };
    expect(schema.safeParse(newborn).success).toBe(true);
    expect(schema.safeParse({ ...newborn, birthDate: '2026-10-13' }).success).toBe(false);
  });
});

describe('member edit drafts', () => {
  it('restores incomplete work without treating it as a valid submission', () => {
    const draft = {
      ...base,
      fullName: '',
      birthDate: '',
      reason: 'Đang đối chiếu',
      familyVisibility: 'private',
      evidenceName: 'Gia-pha.pdf',
      portraitDataUrl: '',
    };
    expect(memberDraftSchema.safeParse(draft).success).toBe(true);
    expect(createMemberSchema(membersFixture).safeParse(draft).success).toBe(false);
  });
  it('does not restore an unsafe portrait URL from browser storage', () => {
    expect(
      memberDraftSchema.safeParse({ ...base, portraitDataUrl: 'https://example.test/track.png' })
        .success,
    ).toBe(false);
  });
});
