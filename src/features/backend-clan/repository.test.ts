import { beforeEach, describe, expect, it, vi } from 'vitest';
const { apiDataRequest, apiVoidRequest } = vi.hoisted(() => ({
  apiDataRequest: vi.fn(),
  apiVoidRequest: vi.fn(),
}));
vi.mock('@/shared/api/client', () => ({ apiDataRequest, apiVoidRequest }));
import { backendAccountRepository as account, backendClanRepository as repo } from './repository';
import {
  accountSchema,
  clanInput,
  createClanInput,
  membershipSchema,
  passwordInput,
  roleCode,
  roleSchema,
} from './model';
describe('native clan, invitation and account contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiDataRequest.mockImplementation(
      async (path: string, _schema: unknown, options?: { body?: string; method?: string }) => {
        const body = options?.body ? JSON.parse(options.body) : {};
        if (path.startsWith('/clans/8/members?page=') || path.startsWith('/invitations?'))
          return { content: [] };
        if (path === '/clans/8/roles')
          return options?.method === 'POST' ? { id: 3, clanId: 8, ...body } : [];
        if (path.includes('/members') && !path.includes('candidates'))
          return { id: 1, clanId: 8, userId: 22, status: 'ACTIVE', ...body };
        if (path === '/invitations')
          return { id: 55, inviteCode: 'ABC', status: 'PENDING', ...body };
        if (path === '/invitations/55') return { id: 55, clanId: 8 };
        if (path.startsWith('/invitations/code/'))
          return {
            id: 55,
            clanId: 8,
            inviteCode: decodeURIComponent(path.split('/')[3]),
            status: path.endsWith('/accept')
              ? 'ACCEPTED'
              : path.endsWith('/decline')
                ? 'DECLINED'
                : 'PENDING',
          };
        if (path === '/clans/8/transfer-ownership') return { id: 8, name: 'Nguyễn', ...body };
        if (path === '/clans' || path === '/clans/8') return { id: 8, name: 'Nguyễn', ...body };
        return {};
      },
    );
    apiVoidRequest.mockResolvedValue(undefined);
  });
  const request = (index = 0) => apiDataRequest.mock.calls[index];
  it('reads exact clan detail and creates ordinary owner-backed clans, no local role claim', async () => {
    await repo.detail(8);
    expect(request()[0]).toBe('/clans/8');
    await repo.create({
      name: 'Dòng họ Nguyễn',
      code: 'NGUYEN-API',
      description: '',
      avatarUrl: '',
      coverUrl: '',
    });
    expect(request(1)[0]).toBe('/clans');
    expect(JSON.parse(request(1)[2].body)).toEqual({
      name: 'Dòng họ Nguyễn',
      code: 'NGUYEN-API',
      description: '',
      avatarUrl: '',
      coverUrl: '',
    });
  });
  it('uses PUT allowlist without immutable clan code or local actor role', async () => {
    await repo.update(8, { name: 'Nguyễn', description: 'Mô tả', avatarUrl: '', coverUrl: '' });
    expect(request()[0]).toBe('/clans/8');
    expect(request()[2].method).toBe('PUT');
    expect(JSON.parse(request()[2].body)).not.toHaveProperty('role');
  });
  it('loads paginated account memberships without treating them as genealogy people', async () => {
    await repo.members(8, 2);
    expect(request()[0]).toBe('/clans/8/members?page=2&size=20');
  });
  it('fails closed when membership rows belong to another clan', async () => {
    apiDataRequest.mockResolvedValue({ content: [{ clanId: 9 }] });
    await expect(repo.members(8, 0)).rejects.toThrow('không thuộc dòng họ đang chọn');
  });
  it('fails closed on foreign roles and serializes candidate emails safely', async () => {
    apiDataRequest.mockResolvedValueOnce([{ clanId: 9 }]);
    await expect(repo.roles(8)).rejects.toThrow('không thuộc dòng họ đang chọn');
    await repo.candidate(8, ' test+tag@example.test ');
    expect(request(1)[0]).toBe('/clans/8/member-candidates?email=test%2Btag%40example.test');
  });
  it('adds only server candidate ID and optional server role ID', async () => {
    await repo.addMember(8, 22);
    expect(JSON.parse(request()[2].body)).toEqual({ userId: 22 });
    await repo.addMember(8, 22, 3);
    expect(JSON.parse(request(1)[2].body)).toEqual({ userId: 22, roleId: 3 });
  });
  it('assigns role by account userId, not membership row ID', async () => {
    await repo.assignRole(8, 22, 3);
    expect(request()[0]).toBe('/clans/8/members/22/role');
    expect(request()[2].method).toBe('PUT');
    expect(JSON.parse(request()[2].body)).toEqual({ roleId: 3 });
  });
  it('creates current CLAN_MANAGER code without claiming owner capability', async () => {
    await repo.createRole(8, { code: 'CLAN_MANAGER', name: 'Quản lý', description: 'Điều phối' });
    expect(request()[0]).toBe('/clans/8/roles');
    expect(JSON.parse(request()[2].body)).toEqual({
      clanId: 8,
      code: 'CLAN_MANAGER',
      name: 'Quản lý',
      description: 'Điều phối',
    });
  });
  it('inviterId must come from authenticated /me, not an invented member fixture', async () => {
    await repo.createInvitation(8, 42, 'member@example.test');
    expect(request()[0]).toBe('/invitations');
    expect(JSON.parse(request()[2].body)).toEqual({
      clanId: 8,
      inviterId: 42,
      inviteeEmail: 'member@example.test',
    });
  });
  it('reads invitation pages and detail exactly', async () => {
    await repo.invitations(8, 1);
    await repo.invitation(55);
    expect(request()[0]).toBe('/invitations?clanId=8&page=1&size=20');
    expect(request(1)[0]).toBe('/invitations/55');
  });
  it('rejects foreign invitation scope', async () => {
    apiDataRequest.mockResolvedValue({ content: [{ clanId: 9 }] });
    await expect(repo.invitations(8, 0)).rejects.toThrow('không thuộc dòng họ đang chọn');
  });
  it('encodes invitation code paths and sends bodyless acceptance/decline', async () => {
    await repo.lookupInvitation('AB/C');
    await repo.respondInvitation('AB/C', 'accept');
    await repo.respondInvitation('AB/C', 'decline');
    expect(request()[0]).toBe('/invitations/code/AB%2FC');
    expect(request(1)[0]).toBe('/invitations/code/AB%2FC/accept');
    expect(request(2)[0]).toBe('/invitations/code/AB%2FC/decline');
    expect(request(1)[2]).toEqual({ method: 'POST' });
  });
  it('profile PATCH only sends fullName/avatarUrl and explicit null clears avatar', async () => {
    await account.profile(' Nguyễn A ', '');
    expect(request()[0]).toBe('/users/me');
    expect(request()[2].method).toBe('PATCH');
    expect(JSON.parse(request()[2].body)).toEqual({ fullName: 'Nguyễn A', avatarUrl: null });
  });
  it('password change preserves whitespace and uses current/new contract only', async () => {
    await account.password({ currentPassword: 'OldPass123', newPassword: ' NewPass123 ' });
    expect(apiVoidRequest.mock.calls[0][0]).toBe('/users/me/password');
    expect(JSON.parse(apiVoidRequest.mock.calls[0][1].body)).toEqual({
      currentPassword: 'OldPass123',
      newPassword: ' NewPass123 ',
    });
  });
  it('phone uses void contracts and verification contains code, never a caller-supplied user or phone', async () => {
    await account.phoneOtp('0912345678');
    await account.phoneVerify('123456');
    expect(apiVoidRequest.mock.calls[0][0]).toBe('/users/me/phone/otp');
    expect(apiVoidRequest.mock.calls[1][0]).toBe('/users/me/phone/verify');
    expect(JSON.parse(apiVoidRequest.mock.calls[1][1].body)).toEqual({ code: '123456' });
  });
  it('schema accepts membership without role after invitation but preserves status', () => {
    expect(
      membershipSchema.parse({ id: 1, userId: 22, clanId: 8, status: 'ACTIVE' }).roleId,
    ).toBeUndefined();
  });
  it('does not accept unsafe IDs or unsupported role names', () => {
    expect(() => repo.detail(Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(() =>
      repo.createRole(8, { code: 'manager', name: 'Manager', description: '' }),
    ).toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('keeps avatar clearing/account verification distinct from mutable role/email', () => {
    expect(
      accountSchema.parse({
        id: 1,
        email: 'a@example.test',
        fullName: 'A',
        phoneVerified: false,
        emailVerified: true,
        status: 'ACTIVE',
      }),
    ).not.toHaveProperty('role');
    expect(
      clanInput.safeParse({ name: 'A', description: '', avatarUrl: '', coverUrl: '' }).success,
    ).toBe(false);
    expect(
      passwordInput.safeParse({ currentPassword: 'SamePass123', newPassword: 'SamePass123' })
        .success,
    ).toBe(false);
  });
  it('does not hide API errors behind local success', async () => {
    const denied = new Error('503 provider unavailable');
    apiVoidRequest.mockRejectedValueOnce(denied);
    await expect(account.phoneOtp('0912345678')).rejects.toBe(denied);
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('accepts exactly d5f118c role codes and rejects stale role enums', () => {
    expect(roleCode.options).toEqual(['CLAN_ADMINISTRATOR', 'CLAN_MANAGER', 'CLAN_MEMBER']);
    for (const code of roleCode.options)
      expect(roleSchema.safeParse({ id: 3, clanId: 8, name: 'Vai trò', code }).success).toBe(true);
    for (const code of [
      'LEADER',
      'CO_LEADER',
      'ELDER',
      'MEMBER',
      'GUEST',
      'PLATFORM_ADMINISTRATOR',
    ]) {
      expect(roleCode.safeParse(code).success).toBe(false);
    }
  });
  it('requires nonblank clan code before network calls', () => {
    const input = { name: 'Dòng họ', code: '   ', description: '', avatarUrl: '', coverUrl: '' };
    expect(createClanInput.safeParse(input).success).toBe(false);
    expect(() => repo.create(input)).toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('rejects a different clan detail/update response', async () => {
    apiDataRequest.mockResolvedValue({ id: 9 });
    await expect(repo.detail(8)).rejects.toThrow('không khớp dòng họ đang chọn');
    await expect(
      repo.update(8, { name: 'Nguyễn', description: '', avatarUrl: '', coverUrl: '' }),
    ).rejects.toThrow('không khớp dòng họ đang chọn');
  });
  it('rejects foreign membership/role mutation responses', async () => {
    apiDataRequest.mockResolvedValue({ id: 1, clanId: 9, userId: 22 });
    await expect(repo.addMember(8, 22)).rejects.toThrow('không thuộc dòng họ đang chọn');
    await expect(repo.assignRole(8, 22, 3)).rejects.toThrow('không thuộc dòng họ đang chọn');
    await expect(
      repo.createRole(8, { code: 'CLAN_MANAGER', name: 'Quản lý', description: '' }),
    ).rejects.toThrow('không thuộc dòng họ đang chọn');
    apiDataRequest.mockResolvedValue({ id: 1, clanId: 8, userId: 99 });
    await expect(repo.assignRole(8, 22, 3)).rejects.toThrow('không khớp tài khoản');
  });
  it('does not render success for an invitation returned for another recipient', async () => {
    apiDataRequest.mockResolvedValue({
      id: 55,
      clanId: 8,
      inviterId: 42,
      inviteeEmail: 'other@example.test',
    });
    await expect(repo.createInvitation(8, 42, 'member@example.test')).rejects.toThrow('không khớp');
    apiDataRequest.mockResolvedValue({ id: 56, clanId: 8 });
    await expect(repo.invitation(55)).rejects.toThrow('không khớp lời mời đang chọn');
  });
  it('rejects negative and fractional page numbers before sending', async () => {
    await expect(repo.members(8, -1)).rejects.toThrow();
    await expect(repo.invitations(8, 0.5)).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('requires invitation code and final decision to match the response', async () => {
    apiDataRequest.mockResolvedValue({ inviteCode: 'OTHER', status: 'ACCEPTED' });
    await expect(repo.lookupInvitation('EXPECTED')).rejects.toThrow('không khớp mã');
    await expect(repo.respondInvitation('EXPECTED', 'accept')).rejects.toThrow(
      'Chưa xác nhận được quyết định',
    );
    apiDataRequest.mockResolvedValue({ inviteCode: 'EXPECTED', status: 'PENDING' });
    await expect(repo.respondInvitation('EXPECTED', 'accept')).rejects.toThrow(
      'Chưa xác nhận được quyết định',
    );
  });
  it('sends transfer-ownership to correct path with newOwnerUserId', async () => {
    await repo.transferOwnership(8, 22);
    expect(request()[0]).toBe('/clans/8/transfer-ownership');
    const body = JSON.parse((request()[2] as { body?: string })?.body ?? '{}') as Record<
      string,
      unknown
    >;
    expect(body).toEqual({ newOwnerUserId: 22 });
  });
  it('rejects transferOwnership when server returns mismatched clanId', async () => {
    apiDataRequest.mockResolvedValue({ id: 99, name: 'Other' });
    await expect(repo.transferOwnership(8, 22)).rejects.toThrow('không khớp dòng họ đang bàn giao');
  });
});
