import { z } from 'zod';
import { isMockMode } from '@/shared/config/env';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import type { AuthUser } from './schemas';

export const availableClan = {
  id: 'nguyen-dinh',
  name: 'Dòng họ Nguyễn Đình',
  location: 'Quảng Nam',
};
export const invitationCode = 'NGUYENDINH-2026';
const requestSchema = z.object({
  id: z.string(),
  userId: z.string(),
  kind: z.enum(['join', 'create']),
  clanName: z.string(),
  location: z.string(),
  relation: z.string(),
  status: z.literal('pending'),
  createdAt: z.string(),
});
export type OnboardingRequest = z.infer<typeof requestSchema>;

export function normalizeClanSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}
export function findAvailableClan(name: string, location = '') {
  const query = normalizeClanSearch(name);
  return Boolean(
    query &&
    normalizeClanSearch(availableClan.name).includes(query) &&
    (!location.trim() ||
      normalizeClanSearch(availableClan.location).includes(normalizeClanSearch(location))),
  );
}
/** A fixture invitation grants membership only, never another person's profile or administrator role. */
export function invitedMembership(user: AuthUser, code: string): Pick<AuthUser, 'clanId' | 'role'> {
  if (!isMockMode) throw new Error('Xác minh mã mời cần kết nối dịch vụ dòng họ.');
  if (user.clanId) throw new Error('Tài khoản đã có dòng họ.');
  if (code.trim().toUpperCase() !== invitationCode)
    throw new Error('Mã mời không đúng hoặc đã hết hạn.');
  return { clanId: availableClan.id, role: 'member' };
}
export function readOnboardingRequests(userId: string): OnboardingRequest[] {
  const schema = z.array(requestSchema);
  const records = readDemo<OnboardingRequest[]>(
    `onboarding:${userId}`,
    [],
    (value): value is OnboardingRequest[] => schema.safeParse(value).success,
  );
  return records.filter((record) => record.userId === userId);
}
export function saveOnboardingRequest(
  user: AuthUser,
  input: { kind: 'join' | 'create'; clanName: string; location?: string; relation?: string },
) {
  if (!isMockMode) throw new Error('Yêu cầu này cần kết nối dịch vụ dòng họ.');
  if (user.clanId) throw new Error('Tài khoản đã có dòng họ.');
  if (input.clanName.trim().length < 2) throw new Error('Nhập tên dòng họ từ 2 ký tự.');
  if (input.kind === 'join' && (input.relation?.trim().length ?? 0) < 10)
    throw new Error('Mô tả mối liên hệ ít nhất 10 ký tự.');
  const previous = readOnboardingRequests(user.id);
  const duplicate = previous.find(
    (item) =>
      item.kind === input.kind &&
      normalizeClanSearch(item.clanName) === normalizeClanSearch(input.clanName),
  );
  if (duplicate) return duplicate;
  const request = requestSchema.parse({
    id: `REQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    userId: user.id,
    kind: input.kind,
    clanName: input.clanName.trim(),
    location: input.location?.trim() ?? '',
    relation: input.relation?.trim() ?? '',
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
  if (!writeDemo(`onboarding:${user.id}`, [request, ...previous]))
    throw new Error('Chưa lưu được yêu cầu. Vui lòng cho phép lưu trữ trong trình duyệt.');
  return request;
}
