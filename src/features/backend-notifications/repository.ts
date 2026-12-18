import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';

const id = z.number().int().positive();
export const personalNoticeSchema = z.object({
  id,
  sourceId: id,
  category: z.enum(['EVENT', 'DONATION', 'SUCCESSION']),
  clanId: id,
  clanName: z.string(),
  referenceType: z.string(),
  referenceId: id,
  branchId: id.nullish(),
  campaignId: id.nullish(),
  refundRequestId: id.nullish(),
  issueId: id.nullish(),
  kind: z.string(),
  title: z.string(),
  status: z.enum(['SENT', 'READ']),
  createdAt: z.string(),
});
export type PersonalNotice = z.infer<typeof personalNoticeSchema>;
export const inboxSchema = pageSchema(personalNoticeSchema).extend({
  unreadCount: z.number().int().min(0),
});
export const personalInboxRepository = {
  list(query: URLSearchParams, signal?: AbortSignal) {
    return apiDataRequest(`/notifications/inbox?${query}`, inboxSchema, { signal });
  },
  read(noticeId: number) {
    if (!Number.isSafeInteger(noticeId) || noticeId < 1) throw new Error('Thông báo không hợp lệ.');
    return apiVoidRequest(`/notifications/inbox/${noticeId}/read`, { method: 'POST' });
  },
};
