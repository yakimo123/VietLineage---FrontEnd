import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { resourceId } from '@/features/backend-clan/model';

const date = z.iso.date();
const appointment = z.object({
  id: z.number().int(),
  familyMemberId: z.number().int(),
  fullName: z.string(),
  userId: z.number().int().nullable(),
  position: z.enum(['CLAN_HEAD', 'DEPUTY_HEAD', 'SECRETARY', 'TREASURER', 'MEMBER', 'OTHER']),
  customPositionTitle: z.string().nullable(),
  startDate: date,
  endDate: date.nullable(),
});
export const committeeTermSchema = z.object({
  id: z.number().int(),
  clanId: z.number().int(),
  termName: z.string(),
  termStartDate: date,
  termEndDate: date,
  status: z.enum(['DRAFT', 'CURRENT', 'PAST']),
  description: z.string().nullable(),
  appointments: z.array(appointment),
});
export type CommitteeTerm = z.infer<typeof committeeTermSchema>;
const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
const path = (clanId: number) => `/clans/${resourceId(clanId)}/committee-terms`;
const scoped = (clanId: number, row: CommitteeTerm) => {
  if (row.clanId !== clanId) throw new Error('Nhiệm kỳ không thuộc dòng họ đang chọn.');
  return row;
};
export const committeeRepository = {
  async list(clanId: number, signal?: AbortSignal) {
    const rows = await apiDataRequest(path(clanId), z.array(committeeTermSchema), { signal });
    return rows.map((row) => scoped(clanId, row));
  },
  create(
    clanId: number,
    input: { termName: string; termStartDate: string; termEndDate: string; historical: boolean },
  ) {
    return apiDataRequest(path(clanId), committeeTermSchema, json(input)).then((row) =>
      scoped(clanId, row),
    );
  },
  activate(clanId: number, termId: number) {
    return apiDataRequest(`${path(clanId)}/${resourceId(termId)}/activate`, committeeTermSchema, {
      method: 'POST',
    }).then((row) => scoped(clanId, row));
  },
  close(clanId: number, termId: number, endDate: string) {
    return apiDataRequest(
      `${path(clanId)}/${resourceId(termId)}/close?${new URLSearchParams({ endDate })}`,
      committeeTermSchema,
      { method: 'POST' },
    ).then((row) => scoped(clanId, row));
  },
  appoint(
    clanId: number,
    termId: number,
    input: {
      familyMemberId: number;
      position: CommitteeTerm['appointments'][number]['position'];
      startDate: string;
      endDate?: string;
      customPositionTitle?: string;
    },
  ) {
    return apiDataRequest(
      `${path(clanId)}/${resourceId(termId)}/appointments`,
      committeeTermSchema,
      json(input),
    ).then((row) => scoped(clanId, row));
  },
  endAppointment(clanId: number, termId: number, appointmentId: number, endDate: string) {
    return apiDataRequest(
      `${path(clanId)}/${resourceId(termId)}/appointments/${resourceId(appointmentId)}/end?${new URLSearchParams({ endDate })}`,
      committeeTermSchema,
      { method: 'POST' },
    ).then((row) => scoped(clanId, row));
  },
  removeDraftAppointment(clanId: number, termId: number, appointmentId: number) {
    return apiDataRequest(
      `${path(clanId)}/${resourceId(termId)}/appointments/${resourceId(appointmentId)}`,
      committeeTermSchema,
      { method: 'DELETE' },
    ).then((row) => scoped(clanId, row));
  },
};
