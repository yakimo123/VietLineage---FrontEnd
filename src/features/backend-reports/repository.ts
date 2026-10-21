import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import {
  concludeSchema,
  createReportSchema,
  detailSchema,
  historySchema,
  queueSchema,
  receiptSchema,
  reportStatus,
} from './model';
import type { CreateReport } from './model';
const id = (value: number) => z.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(value);
const version = (value: number) =>
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).parse(value);
const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    content: z.array(item),
    pageNumber: z.number().int().nonnegative(),
    pageSize: z.number().int().positive(),
    totalElements: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
    last: z.boolean(),
  });
function paging(page: number, status?: z.infer<typeof reportStatus>) {
  const query = new URLSearchParams({
    page: String(
      z
        .number()
        .int()
        .nonnegative()
        .max(Math.floor(100000 / 12))
        .parse(page),
    ),
    size: '12',
  });
  if (status) query.set('status', reportStatus.parse(status));
  return query;
}
function checkDetail<T extends { id: number }>(result: T, reportId: number) {
  if (result.id !== reportId) throw new Error('Phản hồi không khớp mã phản ánh.');
  return result;
}
const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
export const backendReportsRepository = {
  mine(page: number, status?: z.infer<typeof reportStatus>, signal?: AbortSignal) {
    return apiDataRequest(`/reports/me?${paging(page, status)}`, pageSchema(receiptSchema), {
      signal,
    });
  },
  async detail(reportId: number, clanId?: number, signal?: AbortSignal) {
    return checkDetail(
      await apiDataRequest(
        clanId ? `/clans/${id(clanId)}/reports/${id(reportId)}` : `/reports/me/${id(reportId)}`,
        detailSchema,
        { signal },
      ),
      reportId,
    );
  },
  queue(clanId: number, page: number, status?: z.infer<typeof reportStatus>, signal?: AbortSignal) {
    return apiDataRequest(
      `/clans/${id(clanId)}/reports?${paging(page, status)}`,
      pageSchema(queueSchema),
      { signal },
    );
  },
  create(clanId: number, body: CreateReport) {
    return apiDataRequest(
      `/clans/${id(clanId)}/reports`,
      receiptSchema,
      json(createReportSchema.parse(body)),
    );
  },
  history(clanId: number, reportId: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/clans/${id(clanId)}/reports/${id(reportId)}/history`,
      z.array(historySchema),
      { signal },
    );
  },
  async start(
    clanId: number,
    reportId: number,
    expectedVersion: number,
    expectedTargetVersion: number,
  ) {
    return checkDetail(
      await apiDataRequest(
        `/clans/${id(clanId)}/reports/${id(reportId)}/start-review`,
        receiptSchema,
        json({
          expectedVersion: version(expectedVersion),
          expectedTargetVersion: version(expectedTargetVersion),
        }),
      ),
      reportId,
    );
  },
  async conclude(clanId: number, reportId: number, input: z.infer<typeof concludeSchema>) {
    return checkDetail(
      await apiDataRequest(
        `/clans/${id(clanId)}/reports/${id(reportId)}/conclusion`,
        receiptSchema,
        json(concludeSchema.parse(input)),
      ),
      reportId,
    );
  },
};
