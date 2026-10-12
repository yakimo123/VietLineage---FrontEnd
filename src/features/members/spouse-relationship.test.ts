import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memberRepository } from './repository';
import { membersFixture } from './data';
import { createMemberSchema, memberDraftSchema, restoreDraftSpouseId } from './schema';
import { spouseRelationshipError } from './spouse-relationship';
import type { Member, NewMember } from './types';

const actor = vi.hoisted(() => ({ id: 'submitter' }));
vi.mock('@/features/auth/api/offline-accounts', () => ({
  getActiveLocalUser: () => ({
    id: actor.id,
    fullName: 'Quản trị viên thử nghiệm',
    role: 'clan-admin',
    clanId: 'nguyen-dinh',
    memberId: 'an',
  }),
}));

const unrelated: NewMember = {
  fullName: 'Lê Ngọc Tâm',
  gender: 'female',
  birthDate: '1991-02-03',
  generation: 1,
  hometown: 'Huế',
  occupation: '',
  biography: '',
};
const reason = 'Đối chiếu liên kết hôn phối theo tư liệu gia đình.';
const original = (id: string) => membersFixture.find((member) => member.id === id)!;
const values = (member: Member, spouseId: string) => ({
  ...member,
  generation: String(member.generation),
  deathDate: member.deathDate ?? '',
  fatherId: member.fatherId ?? '',
  motherId: member.motherId ?? '',
  spouseId,
});

describe('reviewed spouse relationship changes', () => {
  let storage: Map<string, string>;
  let setItem: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    actor.id = 'submitter';
    storage = new Map();
    setItem = vi.fn((key: string, value: string) => storage.set(key, value));
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem,
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const approve = async (id: string) => {
    actor.id = 'independent-reviewer';
    return memberRepository.reviewProposal({ id, decision: 'approved', note: 'Đã đối chiếu.' });
  };

  it('validates self, missing and occupied spouse links at the form boundary', () => {
    for (const spouseId of ['an', 'missing', 'mai']) {
      const result = createMemberSchema(membersFixture, 'an').safeParse(
        values(original('an'), spouseId),
      );
      expect(result.success).toBe(false);
      if (!result.success)
        expect(result.error.issues.some((issue) => issue.path.includes('spouseId'))).toBe(true);
    }
  });

  it('checks ancestry through both parents including the proposed parent values', () => {
    const records = membersFixture.map((member) => ({ ...member, spouseId: undefined }));
    expect(spouseRelationshipError(records, 'an', 'minh')).toContain('tổ tiên');
    expect(spouseRelationshipError(records, 'lan', 'an')).toContain('hậu duệ');
    expect(spouseRelationshipError(records, 'nam', 'mai', { motherId: 'mai' })).toContain(
      'tổ tiên',
    );
  });

  it('does not infer genealogy levels from a spouse or require matching stored Đời values', async () => {
    const spouse = await memberRepository.create(unrelated);
    expect(
      createMemberSchema([...membersFixture, spouse], 'an').safeParse(
        values(original('an'), spouse.id),
      ).success,
    ).toBe(true);
    const proposal = await memberRepository.submitProposal(
      'an',
      { ...original('an'), spouseId: spouse.id },
      reason,
    );
    expect(
      (await memberRepository.list()).find((member) => member.id === 'an')?.spouseId,
    ).toBeUndefined();
    expect(
      (await memberRepository.list()).find((member) => member.id === spouse.id)?.spouseId,
    ).toBeUndefined();
    expect(proposal.status).toBe('pending');
    await approve(proposal.id);
    const records = await memberRepository.list();
    expect(records.find((member) => member.id === 'an')).toMatchObject({
      spouseId: spouse.id,
      generation: 3,
    });
    expect(records.find((member) => member.id === spouse.id)).toMatchObject({
      spouseId: 'an',
      generation: 1,
    });
  });

  it('requires review for local additions too and rejects a one-sided create', async () => {
    const added = await memberRepository.create(unrelated);
    await expect(
      memberRepository.update(added.id, { ...unrelated, spouseId: 'an' }),
    ).rejects.toThrow('cần gửi đề xuất');
    await expect(memberRepository.create({ ...unrelated, spouseId: 'an' })).rejects.toThrow(
      'Thêm hồ sơ trước',
    );
    expect(
      (await memberRepository.list()).find((member) => member.id === added.id)?.spouseId,
    ).toBeUndefined();
    const proposal = await memberRepository.submitProposal(
      added.id,
      { ...unrelated, spouseId: 'an' },
      reason,
    );
    expect(proposal.status).toBe('pending');
  });

  it('replaces both old and new reciprocal links in one persisted member-state transaction', async () => {
    const spouse = await memberRepository.create(unrelated);
    const proposal = await memberRepository.submitProposal(
      'hung',
      { ...original('hung'), spouseId: spouse.id },
      reason,
    );
    const writesBefore = setItem.mock.calls.length;
    await approve(proposal.id);
    expect(setItem.mock.calls.length - writesBefore).toBe(1);
    expect(setItem.mock.lastCall?.[0]).toBe('vietlineage.demo.v1.member-state');
    const records = await memberRepository.list();
    expect(records.find((member) => member.id === 'hung')?.spouseId).toBe(spouse.id);
    expect(records.find((member) => member.id === spouse.id)?.spouseId).toBe('hung');
    expect(records.find((member) => member.id === 'mai')?.spouseId).toBeUndefined();
    expect(records.find((member) => member.id === 'an')?.motherId).toBe('mai');
    expect((await memberRepository.listProposals())[0].status).toBe('approved');
  });

  it('unlinks both sides only after independent approval', async () => {
    const input = { ...original('hung') };
    delete input.spouseId;
    const proposal = await memberRepository.submitProposal('hung', input, reason);
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).rejects.toThrow('tự xét duyệt');
    expect((await memberRepository.list()).find((member) => member.id === 'mai')?.spouseId).toBe(
      'hung',
    );
    await approve(proposal.id);
    for (const id of ['hung', 'mai'])
      expect(
        (await memberRepository.list()).find((member) => member.id === id)?.spouseId,
      ).toBeUndefined();
  });

  it('keeps existing links unchanged after rejection', async () => {
    const spouse = await memberRepository.create(unrelated);
    const proposal = await memberRepository.submitProposal(
      'hung',
      { ...original('hung'), spouseId: spouse.id },
      reason,
    );
    actor.id = 'independent-reviewer';
    await memberRepository.reviewProposal({
      id: proposal.id,
      decision: 'rejected',
      note: 'Chưa đủ minh chứng.',
    });
    expect((await memberRepository.list()).find((member) => member.id === 'hung')?.spouseId).toBe(
      'mai',
    );
    expect((await memberRepository.list()).find((member) => member.id === 'mai')?.spouseId).toBe(
      'hung',
    );
    expect(
      (await memberRepository.list()).find((member) => member.id === spouse.id)?.spouseId,
    ).toBeUndefined();
  });

  it('revalidates a selected spouse claimed by another approved proposal', async () => {
    const spouse = await memberRepository.create(unrelated);
    const first = await memberRepository.submitProposal(
      'an',
      { ...original('an'), spouseId: spouse.id },
      reason,
    );
    const second = await memberRepository.submitProposal(
      'nam',
      { ...original('nam'), spouseId: spouse.id },
      reason,
    );
    await approve(second.id);
    await expect(approve(first.id)).rejects.toThrow('đã có liên kết hôn phối');
    expect(
      (await memberRepository.listProposals()).find((item) => item.id === first.id)?.status,
    ).toBe('pending');
    expect(
      (await memberRepository.list()).find((member) => member.id === 'an')?.spouseId,
    ).toBeUndefined();
  });

  it('does not overwrite a newer reciprocal link with an old personal-information proposal', async () => {
    const spouse = await memberRepository.create(unrelated);
    const old = await memberRepository.submitProposal(
      'an',
      { ...original('an'), occupation: 'Thông tin cũ chờ duyệt' },
      reason,
    );
    const relationship = await memberRepository.submitProposal(
      spouse.id,
      { ...unrelated, spouseId: 'an' },
      reason,
    );
    await approve(relationship.id);
    await expect(approve(old.id)).rejects.toThrow('đã thay đổi từ khi gửi');
    expect((await memberRepository.list()).find((member) => member.id === 'an')?.spouseId).toBe(
      spouse.id,
    );
  });

  it('rejects inconsistent incoming links instead of silently creating multiple spouses', () => {
    const records = membersFixture.map((member) =>
      member.id === 'nam' ? { ...member, spouseId: 'an' } : member,
    );
    expect(spouseRelationshipError(records, 'an', 'linh')).toContain('không nhất quán');
    expect(spouseRelationshipError(records, 'linh', 'an')).toContain('đã có liên kết');
  });

  it('does not partially replace any of the three linked records when storage fails', async () => {
    const spouse = await memberRepository.create(unrelated);
    const proposal = await memberRepository.submitProposal(
      'hung',
      { ...original('hung'), spouseId: spouse.id },
      reason,
    );
    setItem.mockImplementationOnce(() => {
      throw new Error('quota');
    });
    await expect(approve(proposal.id)).rejects.toThrow('Không thể lưu');
    const records = await memberRepository.list();
    expect(records.find((member) => member.id === 'hung')?.spouseId).toBe('mai');
    expect(records.find((member) => member.id === 'mai')?.spouseId).toBe('hung');
    expect(records.find((member) => member.id === spouse.id)?.spouseId).toBeUndefined();
    expect((await memberRepository.listProposals())[0].status).toBe('pending');
  });

  it('preserves spouse selection in drafts and accepts older drafts without the field', () => {
    const draft = values(original('an'), 'nam');
    expect(memberDraftSchema.parse(draft).spouseId).toBe('nam');
    const oldDraft: Partial<typeof draft> = { ...draft };
    delete oldDraft.spouseId;
    expect(memberDraftSchema.safeParse(oldDraft).success).toBe(true);
    expect(restoreDraftSpouseId(oldDraft, original('hung'))).toBe('mai');
    expect(restoreDraftSpouseId({ spouseId: '' }, original('hung'))).toBe('');
  });
});
