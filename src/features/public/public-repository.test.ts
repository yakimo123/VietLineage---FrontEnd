import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clanJoinSchema,
  publicClanRepository,
  publicMemberRepository,
  publicProfileUrl,
} from './public-repository';
import { memberRepository } from '@/features/members/repository';
import { membersFixture } from '@/features/members/data';
import { readOnboardingRequests } from '@/features/auth/onboarding';
import { administrationRepository } from '@/features/administration/repository';

const activeAccount = vi.hoisted(() => ({
  id: 'account-a',
  clanId: 'nguyen-dinh' as string | undefined,
}));
vi.mock('@/features/auth/api/offline-accounts', () => ({
  getActiveLocalUser: () => ({
    id: activeAccount.id,
    fullName: 'Quản trị viên đối chiếu',
    role: 'clan-admin',
    clanId: activeAccount.clanId,
    memberId: 'an',
  }),
}));

const joinInput = {
  name: 'Nguyễn Đình Bình',
  birthDate: '2000-01-01',
  gender: 'male' as const,
  phone: '0912345678',
  email: '',
  residence: '',
  relationType: 'paternal' as const,
  relation: 'Cháu nội',
  relative: 'Nguyễn Đình Minh',
  evidence: 'Tên ông nội và gia đình đã được ghi trong phả ký.',
  accurate: true,
  consent: true,
};

describe('privacy-safe public projection and QR state', () => {
  beforeEach(() => {
    activeAccount.id = 'account-a';
    activeAccount.clanId = 'nguyen-dinh';
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('never exposes exact birth dates, contacts or private member updates', async () => {
    const before = await publicMemberRepository.get('vl-an');
    const original = membersFixture.find((member) => member.id === 'an')!;
    const proposal = await memberRepository.submitProposal(
      'an',
      { ...original, biography: 'Nội dung riêng tư chưa cho công khai.' },
      'Cập nhật nội dung nội bộ của thành viên.',
    );
    activeAccount.id = 'account-b';
    await memberRepository.reviewProposal({ id: proposal.id, decision: 'approved', note: '' });
    const after = await publicMemberRepository.get('vl-an');
    expect(after).toEqual(before);
    expect(after).not.toHaveProperty('birthDate');
    expect(after).not.toHaveProperty('phone');
    expect(after).not.toHaveProperty('email');
    expect(after).not.toHaveProperty('biography');
    expect(after).not.toHaveProperty('lifeYears');
  });

  it('does not fall back to a private member when public ID is unknown', async () => {
    expect(await publicMemberRepository.get('an')).toBeNull();
    expect(await publicMemberRepository.get('vl-new-private-member')).toBeNull();
  });

  it('generates public routes and invalidates older QR versions locally', async () => {
    expect(publicProfileUrl('vl-an', 'https://example.test')).toBe(
      'https://example.test/public/members/vl-an?v=1',
    );
    await publicMemberRepository.setQrState({ publicId: 'vl-an', action: 'regenerate' });
    expect(publicProfileUrl('vl-an', 'https://example.test')).toContain('?v=2');
    expect(await publicMemberRepository.get('vl-an', 1)).toBeNull();
    expect(await publicMemberRepository.get('vl-an', 2)).not.toBeNull();
    await publicMemberRepository.setQrState({ publicId: 'vl-an', action: 'disable' });
    expect(await publicMemberRepository.get('vl-an', 2)).toBeNull();
  });

  it('requires both confirmations and valid contact information for join requests', () => {
    const input = joinInput;
    expect(clanJoinSchema.safeParse(input).success).toBe(true);
    expect(clanJoinSchema.safeParse({ ...input, consent: false }).success).toBe(false);
    expect(clanJoinSchema.safeParse({ ...input, phone: 'not-a-phone' }).success).toBe(false);
    expect(clanJoinSchema.safeParse({ ...input, phone: '0.........' }).success).toBe(false);
    expect(clanJoinSchema.safeParse({ ...input, phone: '091 234 5678' }).data?.phone).toBe(
      '0912345678',
    );
  });

  it('keeps one canonical pending request and does not duplicate contact data in storage', async () => {
    activeAccount.clanId = undefined;
    const save = vi.spyOn(localStorage, 'setItem');
    const request = await publicClanRepository.requestJoin(joinInput);
    expect(readOnboardingRequests(activeAccount.id).map((item) => item.id)).toEqual([request.id]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][1]).not.toContain(joinInput.phone);
    expect(save.mock.calls[0][1]).not.toContain(joinInput.birthDate);
    const repeated = await publicClanRepository.requestJoin(joinInput);
    expect(repeated.id).toBe(request.id);
    expect(readOnboardingRequests(activeAccount.id)).toHaveLength(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('does not leave a phantom pending request after persistence fails', async () => {
    activeAccount.clanId = undefined;
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    await expect(publicClanRepository.requestJoin(joinInput)).rejects.toThrow('Chưa lưu được');
    expect(readOnboardingRequests(activeAccount.id)).toEqual([]);
  });

  it('rejects a queued join request submitted by another account', async () => {
    activeAccount.clanId = undefined;
    await expect(
      publicClanRepository.requestJoin(joinInput, 'account-before-switch'),
    ).rejects.toThrow('Phiên tài khoản đã thay đổi');
    expect(readOnboardingRequests('account-before-switch')).toEqual([]);
    expect(readOnboardingRequests(activeAccount.id)).toEqual([]);
  });

  it('rechecks account identity after asynchronously loading the public page', async () => {
    activeAccount.clanId = undefined;
    const read = administrationRepository.read.bind(administrationRepository);
    const spy = vi.spyOn(administrationRepository, 'read').mockImplementationOnce(async () => {
      const state = await read();
      activeAccount.id = 'account-after-switch';
      return state;
    });
    try {
      await expect(publicClanRepository.requestJoin(joinInput, 'account-a')).rejects.toThrow(
        'Phiên tài khoản đã thay đổi',
      );
      expect(readOnboardingRequests('account-a')).toEqual([]);
      expect(readOnboardingRequests(activeAccount.id)).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('retains the selected relationship type and public relative without storing personal contact fields', async () => {
    activeAccount.clanId = undefined;
    const request = await publicClanRepository.requestJoin({
      ...joinInput,
      relationType: 'maternal',
      phone: '0912345678',
      email: 'private-contact@example.test',
      residence: 'Địa chỉ riêng tư',
    });
    expect(request.relation).toContain('Loại quan hệ: Huyết thống bên ngoại.');
    expect(request.relation).toContain(`Người thân được chọn: ${joinInput.relative}.`);
    expect(request.relation).toContain(joinInput.evidence);
    const stored = JSON.stringify(readOnboardingRequests(activeAccount.id));
    expect(stored).not.toContain('0912345678');
    expect(stored).not.toContain('private-contact@example.test');
    expect(stored).not.toContain('Địa chỉ riêng tư');
    expect(stored).not.toContain(joinInput.birthDate);
  });
});
