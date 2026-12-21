import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';

export const inactivitySchema = z.object({
  canManage: z.boolean(),
  clanId: z.number().int().positive(),
  version: z.number().int().nonnegative(),
  ownerId: z.number().int().positive().nullable(),
  candidateId: z.number().int().positive().nullable(),
  inactiveDays: z.number().int().positive().nullable(),
  graceDays: z.number().int().positive().nullable(),
  status: z.enum([
    'NONE',
    'PENDING',
    'ACTIVE',
    'WAITING',
    'DISABLED',
    'BLOCKED',
    'INVALIDATED',
    'COMPLETED',
  ]),
  lastActivityAt: z.string().nullable(),
  warningAt: z.string().nullable(),
  transferAfter: z.string().nullable(),
  acceptedAt: z.string().nullable(),
});
const id = z.number().int().positive();
const version = z.number().int().nonnegative();
const transferDays = z.number().int().min(8).max(36500);
const base = (clanId: number) => `/clans/${id.parse(clanId)}/inactivity-succession`;
async function request(clanId: number, suffix = '', options?: RequestInit) {
  const row = await apiDataRequest(base(clanId) + suffix, inactivitySchema, options);
  if (row.clanId !== clanId) throw new Error('Cấu hình không thuộc dòng họ đang chọn.');
  return row;
}
export const inactivityRepository = {
  get: (clanId: number) => request(clanId),
  configure: (
    clanId: number,
    daysUntilTransfer: number,
    expectedVersion: number,
    candidateUserId: number,
  ) =>
    request(clanId, '', {
      method: 'PUT',
      body: JSON.stringify({
        transferDays: transferDays.parse(daysUntilTransfer),
        expectedVersion: version.parse(expectedVersion),
        candidateUserId: id.parse(candidateUserId),
      }),
    }),
  consent: (clanId: number, accept: boolean, expectedVersion: number) =>
    request(clanId, '/consent', {
      method: 'POST',
      body: JSON.stringify({ accept, expectedVersion: version.parse(expectedVersion) }),
    }),
  disable: (clanId: number, expectedVersion: number) =>
    request(clanId, `?expectedVersion=${version.parse(expectedVersion)}`, { method: 'DELETE' }),
  checkIn: (clanId: number) => request(clanId, '/check-in', { method: 'POST' }),
  activity: () => apiVoidRequest('/users/me/activity', { method: 'POST' }),
};
