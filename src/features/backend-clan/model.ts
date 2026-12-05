import { z } from 'zod';
export const serverId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
// d5f118c: these are server codes, not an authorization/capability matrix.
export const roleCode = z.enum(['CLAN_ADMINISTRATOR', 'CLAN_MANAGER', 'CLAN_MEMBER']);
export const membershipState = z.enum(['ACTIVE', 'PENDING', 'BANNED', 'REMOVED', 'INACTIVE']);
const text = z.string().nullish();
export const clanSchema = z.object({
  id: serverId,
  name: z.string(),
  code: text,
  description: text,
  avatarUrl: text,
  coverUrl: text,
});
export const roleSchema = z.object({
  id: serverId,
  clanId: serverId,
  name: z.string(),
  code: roleCode,
  description: text,
});
export const membershipSchema = z.object({
  id: serverId,
  userId: serverId,
  clanId: serverId,
  roleId: serverId.nullish(),
  roleName: text,
  status: membershipState,
  joinedAt: text,
});
/**
 * The one email rule for invitations and account lookups: dialogs check with it before the
 * repository parses with it, so a typed address is never refused as raw JSON (round 7, P0-2).
 */
export const emailAddress = z.email();
export const isEmailAddress = (value: string) => emailAddress.safeParse(value.trim()).success;
/**
 * Addresses read back from the server are kept as they are: it accepts some (`a@b`) the dialogs
 * refuse, and one such row must not fail a whole list (round 7, P2-29).
 */
const readEmail = z.string();
export const candidateSchema = z.object({
  userId: serverId,
  fullName: z.string(),
  email: readEmail,
  alreadyMember: z.boolean(),
  membershipStatus: membershipState.nullish(),
  roleId: serverId.nullish(),
  roleName: text,
});
export const invitationSchema = z.object({
  id: serverId,
  clanId: serverId,
  inviterId: serverId,
  inviteeEmail: readEmail,
  inviteeId: serverId.nullish(),
  inviteCode: z.string(),
  status: z.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED']),
  expiredAt: text,
});
export const accountSchema = z.object({
  id: serverId,
  email: readEmail,
  fullName: z.string(),
  phone: text,
  avatarUrl: text,
  status: z.enum(['ACTIVE', 'INACTIVE', 'PENDING', 'BANNED']),
  phoneVerified: z.boolean(),
  emailVerified: z.boolean(),
});
export const clanInput = z.object({
  name: z.string().trim().min(2).max(255),
  description: z.string().max(2000),
  avatarUrl: z.string().max(512),
  coverUrl: z.string().max(512),
});
// The DTO annotation is optional, but the current database column is NOT NULL/UNIQUE.
export const createClanInput = clanInput.extend({ code: z.string().trim().min(1).max(50) });
export const passwordInput = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(100).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/),
  })
  .refine((v) => v.currentPassword !== v.newPassword, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
export const transferOwnershipInput = z.object({
  newOwnerUserId: serverId,
});
export type TransferOwnershipInput = z.infer<typeof transferOwnershipInput>;
export type BackendClan = z.infer<typeof clanSchema>;
export type BackendMembership = z.infer<typeof membershipSchema>;
export type BackendInvitation = z.infer<typeof invitationSchema>;
export type BackendAccount = z.infer<typeof accountSchema>;
export const roleLabels: Record<z.infer<typeof roleCode>, string> = {
  CLAN_ADMINISTRATOR: 'Quản trị dòng họ',
  CLAN_MANAGER: 'Quản lý dòng họ',
  CLAN_MEMBER: 'Thành viên dòng họ',
};
export function resourceId(id: number) {
  return String(serverId.parse(id));
}
export function inviteCodePath(code: string) {
  return encodeURIComponent(z.string().trim().min(1).max(128).parse(code));
}
export type RoleCode = z.infer<typeof roleCode>;
export type BackendRole = z.infer<typeof roleSchema>;
export const roleDescriptions: Record<RoleCode, string> = {
  CLAN_ADMINISTRATOR: 'Chức danh của người điều hành không gian dòng họ.',
  CLAN_MANAGER: 'Chức danh cho người hỗ trợ điều phối công việc chung của dòng họ.',
  CLAN_MEMBER: 'Chức danh mặc định của thành viên trong dòng họ.',
};
export const membershipLabels: Record<z.infer<typeof membershipState>, string> = {
  ACTIVE: 'Đang hoạt động',
  PENDING: 'Chờ xác nhận',
  INACTIVE: 'Tạm ngưng',
  REMOVED: 'Đã rời dòng họ',
  BANNED: 'Bị chặn',
};
export const invitationLabels: Record<BackendInvitation['status'], string> = {
  PENDING: 'Đang chờ phản hồi',
  ACCEPTED: 'Đã tham gia',
  DECLINED: 'Đã từ chối',
  EXPIRED: 'Đã hết hạn',
  CANCELLED: 'Đã hủy',
};
const vietnamClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
/**
 * Server time → dd/MM/yyyy · HH:mm in Vietnam time. LocalDateTime strings are already the
 * Vietnam wall clock and are only re-formatted; instants (ending in Z or an offset) are converted.
 */
export function formatServerDateTime(value?: string | null) {
  if (!value) return null;
  if (/T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) return null;
    const parts = Object.fromEntries(
      vietnamClock.formatToParts(instant).map((part) => [part.type, part.value]),
    );
    return `${parts.day}/${parts.month}/${parts.year} · ${parts.hour}:${parts.minute}`;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value);
  if (!match) return null;
  const date = `${match[3]}/${match[2]}/${match[1]}`;
  return match[4] ? `${date} · ${match[4]}:${match[5]}` : date;
}
