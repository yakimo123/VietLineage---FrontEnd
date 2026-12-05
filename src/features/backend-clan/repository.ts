import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import {
  accountSchema,
  candidateSchema,
  clanInput,
  clanSchema,
  createClanInput,
  emailAddress,
  invitationSchema,
  inviteCodePath,
  membershipSchema,
  passwordInput,
  resourceId,
  roleCode,
  roleSchema,
  serverId,
} from './model';
const json = (body: unknown, method = 'POST') => ({ method, body: JSON.stringify(body) });
const scoped = <T extends { clanId: number }>(rows: T[], clanId: number) => {
  if (rows.some((row) => row.clanId !== clanId))
    throw new Error('Dữ liệu nhận về không thuộc dòng họ đang chọn. Hãy thử lại.');
  return rows;
};
const clanScoped = <T extends { id: number }>(row: T, clanId: number) => {
  if (row.id !== clanId)
    throw new Error('Thông tin nhận về không khớp dòng họ đang chọn. Hãy thử lại.');
  return row;
};
const membershipScoped = <T extends { userId: number; clanId: number }>(
  row: T,
  clanId: number,
  userId: number,
) => {
  scoped([row], clanId);
  if (row.userId !== userId)
    throw new Error('Thông tin thành viên nhận về không khớp tài khoản đang chọn. Hãy thử lại.');
  return row;
};
const pageIndex = (page: number) =>
  z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).parse(page);
export const backendClanRepository = {
  detail: (clanId: number, signal?: AbortSignal) =>
    apiDataRequest(`/clans/${resourceId(clanId)}`, clanSchema, { signal }).then((row) =>
      clanScoped(row, clanId),
    ),
  create(input: z.infer<typeof createClanInput>) {
    const parsed = createClanInput.parse(input);
    return apiDataRequest('/clans', clanSchema, json(parsed));
  },
  update: (clanId: number, input: z.infer<typeof clanInput>) =>
    apiDataRequest(
      `/clans/${resourceId(clanId)}`,
      clanSchema,
      json(clanInput.parse(input), 'PUT'),
    ).then((row) => clanScoped(row, clanId)),
  remove: (clanId: number) => apiVoidRequest(`/clans/${resourceId(clanId)}`, { method: 'DELETE' }),
  async members(clanId: number, page: number, signal?: AbortSignal) {
    const data = await apiDataRequest(
      `/clans/${resourceId(clanId)}/members?page=${pageIndex(page)}&size=20`,
      pageSchema(membershipSchema),
      { signal },
    );
    scoped(data.content, clanId);
    return data;
  },
  async roles(clanId: number, signal?: AbortSignal) {
    return scoped(
      await apiDataRequest(`/clans/${resourceId(clanId)}/roles`, z.array(roleSchema), { signal }),
      clanId,
    );
  },
  candidate: (clanId: number, email: string) =>
    apiDataRequest(
      `/clans/${resourceId(clanId)}/member-candidates?${new URLSearchParams({ email: emailAddress.parse(email.trim()) })}`,
      candidateSchema,
    ),
  addMember: (clanId: number, userId: number, roleId?: number) =>
    apiDataRequest(
      `/clans/${resourceId(clanId)}/members`,
      membershipSchema,
      json({
        userId: serverId.parse(userId),
        ...(roleId ? { roleId: serverId.parse(roleId) } : {}),
      }),
    ).then((row) => membershipScoped(row, clanId, userId)),
  assignRole: (clanId: number, userId: number, roleId: number) =>
    apiDataRequest(
      `/clans/${resourceId(clanId)}/members/${resourceId(userId)}/role`,
      membershipSchema,
      json({ roleId: serverId.parse(roleId) }, 'PUT'),
    ).then((row) => membershipScoped(row, clanId, userId)),
  createRole: (clanId: number, input: { code: string; name: string; description: string }) =>
    apiDataRequest(
      `/clans/${resourceId(clanId)}/roles`,
      roleSchema,
      json({
        clanId: serverId.parse(clanId),
        code: roleCode.parse(input.code),
        name: z.string().trim().min(2).max(255).parse(input.name),
        description: z.string().max(2000).parse(input.description),
      }),
    ).then((row) => scoped([row], clanId)[0]),
  transferOwnership: (clanId: number, newOwnerUserId: number) =>
    apiDataRequest(
      `/clans/${resourceId(clanId)}/transfer-ownership`,
      clanSchema,
      json({ newOwnerUserId: serverId.parse(newOwnerUserId) }),
    ).then((row) => {
      if (row.id !== clanId)
        throw new Error('Dòng họ nhận về không khớp dòng họ đang bàn giao. Hãy tải lại.');
      return row;
    }),
  async invitations(clanId: number, page: number, signal?: AbortSignal) {
    const data = await apiDataRequest(
      `/invitations?clanId=${resourceId(clanId)}&page=${pageIndex(page)}&size=20`,
      pageSchema(invitationSchema),
      { signal },
    );
    scoped(data.content, clanId);
    return data;
  },
  invitation: (id: number, signal?: AbortSignal) =>
    apiDataRequest(`/invitations/${resourceId(id)}`, invitationSchema, { signal }).then((row) => {
      if (row.id !== id)
        throw new Error('Lời mời nhận về không khớp lời mời đang chọn. Hãy thử lại.');
      return row;
    }),
  createInvitation: (clanId: number, inviterId: number, inviteeEmail: string) =>
    apiDataRequest(
      '/invitations',
      invitationSchema,
      json({
        clanId: serverId.parse(clanId),
        inviterId: serverId.parse(inviterId),
        inviteeEmail: emailAddress.parse(inviteeEmail.trim()),
      }),
    ).then((row) => {
      scoped([row], clanId);
      if (
        row.inviterId !== inviterId ||
        row.inviteeEmail.toLowerCase() !== inviteeEmail.trim().toLowerCase()
      )
        throw new Error('Lời mời không khớp người gửi hoặc người nhận. Hãy thử lại.');
      return row;
    }),
  lookupInvitation: (code: string) =>
    apiDataRequest(`/invitations/code/${inviteCodePath(code)}`, invitationSchema).then((row) => {
      if (row.inviteCode !== code.trim())
        throw new Error('Lời mời không khớp mã vừa nhập. Hãy kiểm tra lại mã mời.');
      return row;
    }),
  respondInvitation: (code: string, decision: 'accept' | 'decline') =>
    apiDataRequest(`/invitations/code/${inviteCodePath(code)}/${decision}`, invitationSchema, {
      method: 'POST',
    }).then((row) => {
      if (
        row.inviteCode !== code.trim() ||
        row.status !== (decision === 'accept' ? 'ACCEPTED' : 'DECLINED')
      )
        throw new Error(
          'Chưa xác nhận được quyết định với lời mời này. Hãy tải lại để xem trạng thái mới nhất.',
        );
      return row;
    }),
};
export const backendAccountRepository = {
  me: (signal?: AbortSignal) => apiDataRequest('/users/me', accountSchema, { signal }),
  profile: (fullName: string, avatarUrl: string) =>
    apiDataRequest(
      '/users/me',
      accountSchema,
      json(
        {
          fullName: z.string().trim().min(2).max(100).parse(fullName),
          avatarUrl:
            z
              .string()
              .trim()
              .max(255)
              .refine((value) => {
                if (!value) return true;
                try {
                  const url = new URL(value);
                  return (
                    ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
                  );
                } catch {
                  return false;
                }
              })
              .parse(avatarUrl) || null,
        },
        'PATCH',
      ),
    ),
  password: (input: z.infer<typeof passwordInput>) =>
    apiVoidRequest('/users/me/password', {
      ...json(passwordInput.parse(input), 'PUT'),
      refreshOnUnauthorized: false,
    }),
  phoneOtp: (phone: string) =>
    apiVoidRequest(
      '/users/me/phone/otp',
      json({ phone: z.string().trim().min(1).max(40).parse(phone) }),
    ),
  /** Turns the signed-in account off (no undo from the app); the caller signs out afterwards. */
  deactivate: (userId: number) =>
    apiVoidRequest(`/users/${resourceId(userId)}`, { method: 'DELETE' }),
  phoneVerify: (code: string) =>
    apiVoidRequest(
      '/users/me/phone/verify',
      json({ code: z.string().trim().min(4).max(10).parse(code) }),
    ),
};
