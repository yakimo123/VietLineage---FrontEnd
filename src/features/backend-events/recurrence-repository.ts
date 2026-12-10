import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { eventInputSchema, serverId, serverPage, serverVersion } from './model';

export const recurrencePattern = z.enum(['WEEKLY', 'MONTHLY', 'YEARLY_SOLAR', 'YEARLY_LUNAR']);
export const recurrenceEnd = z.enum(['NEVER', 'UNTIL_DATE', 'AFTER_COUNT']);
export const recurrenceInput = z
  .object({
    event: eventInputSchema,
    pattern: recurrencePattern,
    interval: z.number().int().min(1).max(52),
    endCondition: recurrenceEnd,
    untilDate: z.iso.date().optional(),
    maxOccurrences: z.number().int().min(1).max(100).optional(),
    leapPolicy: z.enum(['LEAP_ONLY', 'REGULAR_MONTH', 'BOTH']).optional(),
    day30Policy: z.enum(['EXACT_ONLY', 'LAST_DAY']).optional(),
    through: z.iso.date(),
  })
  .strict();
export type RecurrenceInput = z.infer<typeof recurrenceInput>;
const seriesSchema = z.object({
  id: serverId,
  clanId: serverId,
  version: serverVersion,
  name: z.string(),
  description: z.string().nullish(),
  durationMinutes: z.number().int().min(1).max(43200).nullish(),
  pattern: recurrencePattern,
  interval: z.number().int().min(1).max(52),
  startDate: z.iso.date(),
  startTime: z.string(),
  endCondition: recurrenceEnd,
  untilDate: z.iso.date().nullish(),
  maxOccurrences: z.number().int().positive().nullish(),
  status: z.enum(['ACTIVE', 'STOPPED']),
  generatedCount: z.number().int().nonnegative(),
});
export type RecurrenceSeries = z.infer<typeof seriesSchema>;
const previewSchema = z.object({
  slots: z.array(z.object({ index: z.number().int().nonnegative(), date: z.iso.date() })).max(100),
  hasMore: z.boolean(),
});
const generationSchema = z.object({
  series: seriesSchema,
  eventIds: z.array(serverId).max(100),
  hasMore: z.boolean(),
});
const base = (clanId: number) => '/clans/' + serverId.parse(clanId) + '/event-recurrences';
const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
function scope(series: RecurrenceSeries, clanId: number, id?: number) {
  if (series.clanId !== clanId || (id !== undefined && series.id !== id)) {
    throw new Error('Phản hồi chuỗi sự kiện sai phạm vi.');
  }
  return series;
}
export const recurrenceRepository = {
  preview(clanId: number, input: RecurrenceInput) {
    return apiDataRequest(
      base(clanId) + '/preview',
      previewSchema,
      json(recurrenceInput.parse(input)),
    );
  },
  async create(clanId: number, input: RecurrenceInput) {
    const result = await apiDataRequest(
      base(clanId),
      generationSchema,
      json(recurrenceInput.parse(input)),
    );
    scope(result.series, clanId);
    return result;
  },
  async list(clanId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      base(clanId) + '?size=20&page=' + z.number().int().min(0).max(100000).parse(page),
      serverPage(seriesSchema),
      { signal },
    );
    result.content.forEach((series) => scope(series, clanId));
    return result;
  },
  async generate(clanId: number, series: RecurrenceSeries, through: string) {
    scope(series, clanId);
    const result = await apiDataRequest(
      base(clanId) + '/' + serverId.parse(series.id) + '/generate',
      generationSchema,
      json({
        expectedVersion: serverVersion.parse(series.version),
        through: z.iso.date().parse(through),
      }),
    );
    scope(result.series, clanId, series.id);
    return result;
  },
  async editFuture(
    clanId: number,
    series: RecurrenceSeries,
    input: {
      name: string;
      description: string | null;
      time: string;
      durationMinutes: number | null;
    },
  ) {
    scope(series, clanId);
    const body = z
      .object({
        expectedVersion: serverVersion,
        name: eventInputSchema.shape.name,
        description: eventInputSchema.shape.description,
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/),
        durationMinutes: z.number().int().min(1).max(43200).nullable(),
      })
      .parse({ expectedVersion: series.version, ...input });
    const result = await apiDataRequest(
      base(clanId) + '/' + serverId.parse(series.id) + '/edit-future',
      z.object({
        series: seriesSchema,
        updatedDrafts: z.number().int().nonnegative(),
        preservedOccurrences: z.number().int().nonnegative(),
      }),
      json(body),
    );
    scope(result.series, clanId, series.id);
    return result;
  },
  async stop(clanId: number, series: RecurrenceSeries) {
    scope(series, clanId);
    return scope(
      await apiDataRequest(
        base(clanId) + '/' + serverId.parse(series.id) + '/stop',
        seriesSchema,
        json({ expectedVersion: serverVersion.parse(series.version) }),
      ),
      clanId,
      series.id,
    );
  },
};
