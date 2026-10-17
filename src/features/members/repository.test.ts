import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memberRepository } from './repository';
import { membersFixture } from './data';
import type { NewMember } from './types';

const activeAccount = vi.hoisted(() => ({
  id: 'account-a' as string | null,
  role: 'clan-admin',
  memberId: 'an',
}));
vi.mock('@/features/auth/api/offline-accounts', () => ({
  getActiveLocalUser: () =>
    activeAccount.id
      ? {
          id: activeAccount.id,
          fullName: 'Người cùng tên',
          role: activeAccount.role,
          clanId: 'nguyen-dinh',
          memberId: activeAccount.memberId,
        }
      : null,
}));

function localStorageFixture() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
}
const input: NewMember = {
  fullName: 'Nguyễn Đình Bình',
  gender: 'male',
  birthDate: '2000-01-01',
  generation: 3,
  hometown: 'Đà Nẵng',
  occupation: '',
  biography: '',
  fatherId: 'hung',
  motherId: 'mai',
};

describe('member repository development adapter', () => {
  let storage: ReturnType<typeof localStorageFixture>;
  beforeEach(() => {
    activeAccount.id = 'account-a';
    activeAccount.role = 'clan-admin';
    activeAccount.memberId = 'an';
    storage = localStorageFixture();
    vi.stubGlobal('localStorage', storage);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['{broken', '', 'null', 'false', '{}', '[{}]'])(
    'preserves unreadable added members instead of replacing them on create: %s',
    async (raw) => {
      const key = 'vietlineage.demo.v1.members';
      storage.setItem(key, raw);
      storage.setItem.mockClear();
      await expect(memberRepository.list()).rejects.toThrow('không hợp lệ');
      await expect(memberRepository.create(input)).rejects.toThrow('không hợp lệ');
      expect(storage.getItem(key)).toBe(raw);
      expect(storage.setItem).not.toHaveBeenCalled();
    },
  );

  it('does not overwrite added members when storage reads are denied', async () => {
    const originalRead = storage.getItem;
    vi.spyOn(storage, 'getItem').mockImplementation((key) => {
      if (key === 'vietlineage.demo.v1.members') throw new Error('Read blocked');
      return originalRead(key);
    });
    await expect(memberRepository.list()).rejects.toThrow('Không đọc được');
    await expect(memberRepository.create(input)).rejects.toThrow('Không đọc được');
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it.each(['{broken', '', 'null', 'false', '[]', '{}', '{"updates":[],"proposals":[{}]}'])(
    'preserves invalid canonical member state rather than returning empty proposals: %s',
    async (raw) => {
      const key = 'vietlineage.demo.v1.member-state';
      storage.setItem(key, raw);
      storage.setItem.mockClear();
      await expect(memberRepository.listProposals()).rejects.toThrow('không hợp lệ');
      await expect(memberRepository.list()).rejects.toThrow('không hợp lệ');
      await expect(
        memberRepository.submitProposal(
          'an',
          membersFixture.find((member) => member.id === 'an')!,
          'Đối chiếu lại hồ sơ theo phả ký.',
        ),
      ).rejects.toThrow('không hợp lệ');
      expect(storage.getItem(key)).toBe(raw);
      expect(storage.setItem).not.toHaveBeenCalled();
    },
  );

  it('does not treat denied canonical reads as a new installation or overwrite stored state', async () => {
    const key = 'vietlineage.demo.v1.member-state';
    const raw = JSON.stringify({ updates: [], proposals: [] });
    storage.setItem(key, raw);
    storage.setItem.mockClear();
    const originalRead = storage.getItem;
    vi.spyOn(storage, 'getItem').mockImplementation((requestedKey) => {
      if (requestedKey === key) throw new Error('Access denied');
      return originalRead(requestedKey);
    });
    await expect(memberRepository.listProposals()).rejects.toThrow('Không đọc được');
    await expect(memberRepository.list()).rejects.toThrow('Không đọc được');
    expect(originalRead(key)).toBe(raw);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('uses valid canonical data without reading corrupt or blocked obsolete legacy records', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const canonical = {
      updates: [{ ...original, occupation: 'Thông tin từ bản lưu chuẩn' }],
      proposals: [],
    };
    storage.setItem('vietlineage.demo.v1.member-state', JSON.stringify(canonical));
    storage.setItem('vietlineage.demo.v1.member-updates', '{broken');
    storage.setItem('vietlineage.demo.v1.member-proposals', 'null');
    storage.setItem.mockClear();
    const originalRead = storage.getItem;
    const read = vi.spyOn(storage, 'getItem').mockImplementation((key) => {
      if (key.endsWith('member-updates') || key.endsWith('member-proposals'))
        throw new Error('Obsolete legacy data must not be read');
      return originalRead(key);
    });
    expect(await memberRepository.listProposals()).toEqual([]);
    expect((await memberRepository.list()).find((member) => member.id === 'an')?.occupation).toBe(
      'Thông tin từ bản lưu chuẩn',
    );
    expect(
      read.mock.calls.some(
        ([key]) => key.endsWith('member-updates') || key.endsWith('member-proposals'),
      ),
    ).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('migrates valid legacy values only when canonical state is absent and does not write during reads', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const before = Object.fromEntries(
      Object.entries(original).filter(([key]) => key !== 'id' && key !== 'isDemoAddition'),
    );
    const proposal = {
      id: 'legacy-proposal',
      memberId: original.id,
      memberName: original.fullName,
      input: { ...before, occupation: 'Đề xuất từ bản lưu cũ' },
      before,
      reason: 'Đối chiếu lại thông tin gia đình.',
      status: 'pending',
      submittedAt: '2026-10-17T08:00:00.000Z',
      submittedBy: { id: 'account-a', fullName: 'Người cùng tên' },
    };
    storage.setItem(
      'vietlineage.demo.v1.member-updates',
      JSON.stringify([{ ...original, occupation: 'Bản lưu cập nhật cũ' }]),
    );
    storage.setItem('vietlineage.demo.v1.member-proposals', JSON.stringify([proposal]));
    storage.setItem.mockClear();
    expect(await memberRepository.listProposals()).toEqual([proposal]);
    expect((await memberRepository.list()).find((member) => member.id === 'an')?.occupation).toBe(
      'Bản lưu cập nhật cũ',
    );
    expect(storage.getItem('vietlineage.demo.v1.member-state')).toBeNull();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it.each(['member-updates', 'member-proposals'])(
    'preserves malformed or schema-invalid legacy %s instead of migrating an empty value',
    async (suffix) => {
      const key = `vietlineage.demo.v1.${suffix}`;
      for (const raw of ['{broken', '', 'null', '{}', '[{}]']) {
        storage.setItem(key, raw);
        storage.setItem.mockClear();
        await expect(memberRepository.listProposals()).rejects.toThrow('không hợp lệ');
        await expect(memberRepository.list()).rejects.toThrow('không hợp lệ');
        expect(storage.getItem(key)).toBe(raw);
        expect(storage.getItem('vietlineage.demo.v1.member-state')).toBeNull();
        expect(storage.setItem).not.toHaveBeenCalled();
      }
    },
  );

  it.each(['member-updates', 'member-proposals'])(
    'does not interpret blocked legacy %s migration as an empty array',
    async (suffix) => {
      const key = `vietlineage.demo.v1.${suffix}`;
      const originalRead = storage.getItem;
      vi.spyOn(storage, 'getItem').mockImplementation((requestedKey) => {
        if (requestedKey === key) throw new Error('Access denied');
        return originalRead(requestedKey);
      });
      await expect(memberRepository.listProposals()).rejects.toThrow('Không đọc được');
      expect(storage.setItem).not.toHaveBeenCalled();
    },
  );

  it('returns a genuine empty state only when canonical and both legacy keys are absent', async () => {
    expect(await memberRepository.listProposals()).toEqual([]);
    expect(await memberRepository.list()).toHaveLength(membersFixture.length);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('keeps a submitted proposal pending without changing member records', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const proposal = await memberRepository.submitProposal(
      'an',
      { ...original, occupation: 'Nhà nghiên cứu phả hệ' },
      'Đối chiếu lại nghề nghiệp theo tư liệu gia đình.',
    );
    expect(proposal.before?.occupation).toBe('Kỹ sư phần mềm');
    expect(proposal.status).toBe('pending');
    expect(proposal.submittedBy).toEqual({ id: 'account-a', fullName: 'Người cùng tên' });
    expect((await memberRepository.list()).find((member) => member.id === 'an')?.occupation).toBe(
      'Kỹ sư phần mềm',
    );
    expect(await memberRepository.listProposals()).toHaveLength(1);
  });

  it('applies an approved proposal to the shared member records', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const proposal = await memberRepository.submitProposal(
      'an',
      { ...original, occupation: 'Nhà nghiên cứu phả hệ' },
      'Đối chiếu lại nghề nghiệp theo tư liệu gia đình.',
    );
    activeAccount.id = 'account-b';
    await memberRepository.reviewProposal({
      id: proposal.id,
      decision: 'approved',
      note: 'Đã đối chiếu.',
    });
    expect((await memberRepository.list()).find((member) => member.id === 'an')?.occupation).toBe(
      'Nhà nghiên cứu phả hệ',
    );
    expect((await memberRepository.listProposals())[0].status).toBe('approved');
    expect((await memberRepository.listProposals())[0].reviewedBy?.id).toBe('account-b');
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).rejects.toThrow('không còn');
  });

  it('does not partially approve when browser persistence fails', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const proposal = await memberRepository.submitProposal(
      'an',
      { ...original, occupation: 'Nhà nghiên cứu phả hệ' },
      'Đối chiếu lại nghề nghiệp theo tư liệu gia đình.',
    );
    storage.setItem.mockImplementationOnce(() => {
      throw new Error('quota');
    });
    activeAccount.id = 'account-b';
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).rejects.toThrow('Không thể lưu');
    expect((await memberRepository.listProposals())[0].status).toBe('pending');
    expect((await memberRepository.list()).find((member) => member.id === 'an')?.occupation).toBe(
      'Kỹ sư phần mềm',
    );
  });

  it('requires a rejection reason and leaves rejected data unchanged', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const proposal = await memberRepository.submitProposal(
      'an',
      { ...original, occupation: 'Nhà nghiên cứu phả hệ' },
      'Đối chiếu lại nghề nghiệp theo tư liệu gia đình.',
    );
    activeAccount.id = 'account-b';
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'rejected', note: '' }),
    ).rejects.toThrow('lý do');
    await memberRepository.reviewProposal({
      id: proposal.id,
      decision: 'rejected',
      note: 'Nguồn chưa đủ.',
    });
    expect((await memberRepository.list()).find((member) => member.id === 'an')?.occupation).toBe(
      original.occupation,
    );
  });

  it('allows direct editing only for newly created local records', async () => {
    const member = await memberRepository.create(input);
    await memberRepository.update(member.id, { ...input, occupation: 'Kỹ sư' });
    expect((await memberRepository.list()).find((item) => item.id === member.id)?.occupation).toBe(
      'Kỹ sư',
    );
    await expect(
      memberRepository.update('an', {
        ...membersFixture.find((item) => item.id === 'an')!,
        occupation: 'Kỹ sư',
      }),
    ).rejects.toThrow('cần gửi đề xuất');
  });

  it('rejects a stale direct-edit baseline without overwriting newer member fields', async () => {
    const original = await memberRepository.create(input);
    const newest = await memberRepository.update(
      original.id,
      { ...input, occupation: 'Nghề nghiệp mới đã lưu' },
      original,
    );
    await expect(
      memberRepository.update(
        original.id,
        { ...input, biography: 'Bản nhập riêng từ phiên chỉnh sửa cũ.' },
        original,
      ),
    ).rejects.toThrow('Hồ sơ đã thay đổi');
    expect(
      (await memberRepository.list()).find((record) => record.id === original.id),
    ).toMatchObject({
      occupation: 'Nghề nghiệp mới đã lưu',
      biography: '',
    });
    await expect(
      memberRepository.update(
        newest.id,
        { ...newest, biography: 'Đã đối chiếu với bản mới nhất.' },
        newest,
      ),
    ).resolves.toMatchObject({
      occupation: 'Nghề nghiệp mới đã lưu',
      biography: 'Đã đối chiếu với bản mới nhất.',
    });
  });

  it('rejects invalid parent generation at the adapter boundary', async () => {
    await expect(memberRepository.create({ ...input, generation: 4 })).rejects.toThrow();
    expect(await memberRepository.list()).toHaveLength(membersFixture.length);
  });

  it('never lets a member directly update a newly added linked profile', async () => {
    const member = await memberRepository.create(input);
    activeAccount.role = 'member';
    activeAccount.memberId = member.id;
    await expect(
      memberRepository.update(member.id, { ...input, occupation: 'Không ghi đè trực tiếp' }),
    ).rejects.toThrow('cần gửi đề xuất');
    expect(
      (await memberRepository.list()).find((record) => record.id === member.id)?.occupation,
    ).toBe('');
    await expect(
      memberRepository.submitProposal(
        member.id,
        { ...input, occupation: 'Nghề nghiệp cần đối chiếu' },
        'Đối chiếu nghề nghiệp trên hồ sơ liên kết.',
      ),
    ).resolves.toMatchObject({ status: 'pending' });
    expect(
      (await memberRepository.list()).find((record) => record.id === member.id)?.occupation,
    ).toBe('');
  });

  it('does not approve an old proposal over newer direct edits to a local record', async () => {
    const member = await memberRepository.create(input);
    const proposal = await memberRepository.submitProposal(
      member.id,
      { ...input, biography: 'Câu chuyện đang chờ đối chiếu.' },
      'Bổ sung câu chuyện theo tài liệu gia đình.',
    );
    await memberRepository.update(member.id, { ...input, occupation: 'Nghề nghiệp mới đã lưu' });
    activeAccount.id = 'account-b';
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).rejects.toThrow('Hồ sơ đã thay đổi');
    expect((await memberRepository.list()).find((record) => record.id === member.id)).toMatchObject(
      {
        occupation: 'Nghề nghiệp mới đã lưu',
        biography: '',
      },
    );
    expect((await memberRepository.listProposals())[0].status).toBe('pending');
    await expect(
      memberRepository.reviewProposal({
        id: proposal.id,
        decision: 'rejected',
        note: 'Cần lập đề xuất từ hồ sơ mới nhất.',
      }),
    ).resolves.toMatchObject({ status: 'rejected' });
  });

  it('keeps personal drafts separate across accounts without reading old shared drafts', async () => {
    await memberRepository.saveDraft('an', { biography: 'Only account A' });
    expect(memberRepository.readDraft('an')).toEqual({ biography: 'Only account A' });
    activeAccount.id = 'account-b';
    expect(memberRepository.readDraft('an')).toBeNull();
    await memberRepository.saveDraft('an', { biography: 'Only account B' });
    activeAccount.id = 'account-a';
    expect(memberRepository.readDraft('an')).toEqual({ biography: 'Only account A' });
  });

  it('requires an account before saving or opening a personal draft', async () => {
    activeAccount.id = null;
    await expect(memberRepository.saveDraft('an', {})).rejects.toThrow('đăng nhập');
    expect(() => memberRepository.readDraft('an')).toThrow('đăng nhập');
  });

  it('blocks self-review by account ID without rejecting a different reviewer with the same name', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const proposal = await memberRepository.submitProposal(
      'an',
      original,
      'Đối chiếu thông tin gia đình.',
    );
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).rejects.toThrow('tự xét duyệt');
    expect((await memberRepository.listProposals())[0].status).toBe('pending');
    activeAccount.id = 'account-b';
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).resolves.toMatchObject({ status: 'approved' });
  });

  it('rejects missing or member-only reviewers at the adapter boundary', async () => {
    const original = membersFixture.find((member) => member.id === 'an')!;
    const proposal = await memberRepository.submitProposal(
      'an',
      original,
      'Đối chiếu thông tin gia đình.',
    );
    activeAccount.id = null;
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).rejects.toThrow('quyền xét duyệt');
    activeAccount.id = 'account-b';
    activeAccount.role = 'member';
    await expect(
      memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' }),
    ).rejects.toThrow('quyền xét duyệt');
  });

  it('does not rely only on hidden UI to protect member mutations', async () => {
    activeAccount.role = 'member';
    activeAccount.memberId = 'hung';
    await expect(memberRepository.create(input)).rejects.toThrow('quyền thêm');
    await expect(
      memberRepository.submitProposal(
        'an',
        membersFixture.find((member) => member.id === 'an')!,
        'Đối chiếu thông tin gia đình.',
      ),
    ).rejects.toThrow('quyền đề xuất');
    await expect(
      memberRepository.submitProposal(
        'hung',
        membersFixture.find((member) => member.id === 'hung')!,
        'Đối chiếu thông tin gia đình.',
      ),
    ).resolves.toMatchObject({ status: 'pending' });
  });
});
