import { z } from 'zod';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { downloadSignedFile, uploadSignedFile } from '@/shared/api/signed-transfer';
import {
  anniversaryDirectoryItemSchema,
  anniversarySchema,
  eventInputSchema,
  eventSchema,
  eventStatus,
  eventType,
  localDateTime,
  locationInputSchema,
  locationSchema,
  mediaChangeSchema,
  mediaSchema,
  memberOptionSchema,
  notificationSchema,
  placeDetailSchema,
  placeSuggestionSchema,
  preferenceSchema,
  privateFileSchema,
  ruleInputSchema,
  ruleSchema,
  serverId,
  serverPage,
  serverVersion,
  uploadSchema,
} from './model';
import type { Anniversary, EventInput, EventType, LocationInput, PrivateFile } from './model';

const id = (value: number) => String(serverId.parse(value));
const page = (value: number) => z.number().int().min(0).max(100000).parse(value);
const base = (clanId: number) => `/clans/${id(clanId)}`;
const events = (clanId: number) => `${base(clanId)}/events`;
const event = (clanId: number, eventId: number) => `${events(clanId)}/${id(eventId)}`;
function scope<T extends { clanId: number }>(result: T, clanId: number) {
  if (result.clanId !== clanId) throw new Error('Phản hồi không thuộc dòng họ đang chọn.');
  return result;
}
function eventScope(result: z.infer<typeof eventSchema>, clanId: number, eventId?: number) {
  scope(result, clanId);
  if (eventId !== undefined && result.id !== eventId) throw new Error('Phản hồi sai sự kiện.');
  return result;
}
const json = (body: unknown, method = 'POST') => ({ method, body: JSON.stringify(body) });
export const backendEventsRepository = {
  async responsibleCandidates(clanId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${events(clanId)}/responsible-candidates?page=${page(index)}&size=20`,
      serverPage(z.object({ userId: serverId, fullName: z.string().min(1) })),
      { signal },
    );
  },
  async trees(clanId: number, index: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/family-trees?clanId=${id(clanId)}&page=${page(index)}&size=20`,
      serverPage(z.object({ id: serverId, clanId: serverId, name: z.string() })),
      { signal },
    );
    result.content.forEach((item) => scope(item, clanId));
    return result;
  },
  async list(
    clanId: number,
    index: number,
    filters: {
      type?: EventType;
      status?: z.infer<typeof eventStatus>;
      /** Vietnam wall-clock bounds (no offset); events overlapping the range are returned. */
      from?: string;
      to?: string;
      size?: number;
    } = {},
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({
      page: String(page(index)),
      size: String(
        z
          .number()
          .int()
          .min(1)
          .max(100)
          .parse(filters.size ?? 12),
      ),
    });
    if (filters.type) query.set('type', eventType.parse(filters.type));
    if (filters.status) query.set('status', eventStatus.parse(filters.status));
    if (filters.from) query.set('from', localDateTime.parse(filters.from));
    if (filters.to) query.set('to', localDateTime.parse(filters.to));
    const result = await apiDataRequest(`${events(clanId)}?${query}`, serverPage(eventSchema), {
      signal,
    });
    result.content.forEach((item) => scope(item, clanId));
    return result;
  },
  async detail(clanId: number, eventId: number, signal?: AbortSignal) {
    return eventScope(
      await apiDataRequest(event(clanId, eventId), eventSchema, { signal }),
      clanId,
      eventId,
    );
  },
  async create(clanId: number, input: EventInput) {
    return eventScope(
      await apiDataRequest(events(clanId), eventSchema, json(eventInputSchema.parse(input))),
      clanId,
    );
  },
  async update(clanId: number, eventId: number, version: number, input: EventInput) {
    const fields = eventInputSchema.parse(input);
    delete fields.branchId;
    return eventScope(
      await apiDataRequest(
        event(clanId, eventId),
        eventSchema,
        json({ expectedVersion: serverVersion.parse(version), ...fields }, 'PATCH'),
      ),
      clanId,
      eventId,
    );
  },
  async announce(clanId: number, eventId: number, version: number, key: string) {
    const result = await apiDataRequest(
      `${event(clanId, eventId)}/announcements`,
      z.object({ eventId: serverId, eventVersion: serverVersion }),
      json({
        expectedEventVersion: serverVersion.parse(version),
        idempotencyKey: z
          .string()
          .regex(/^[A-Za-z0-9_-]{8,100}$/)
          .parse(key),
      }),
    );
    if (result.eventId !== eventId || result.eventVersion !== version)
      throw new Error('Phản hồi thông báo sai sự kiện hoặc phiên bản.');
    return result;
  },
  async transition(clanId: number, eventId: number, version: number, action: 'publish' | 'cancel') {
    z.enum(['publish', 'cancel']).parse(action);
    return eventScope(
      await apiDataRequest(
        `${event(clanId, eventId)}/${action}`,
        eventSchema,
        json({ expectedVersion: serverVersion.parse(version) }),
      ),
      clanId,
      eventId,
    );
  },
  remove(clanId: number, eventId: number, version: number) {
    return apiVoidRequest(
      `${event(clanId, eventId)}?expectedVersion=${serverVersion.parse(version)}`,
      { method: 'DELETE' },
    );
  },
  async locations(clanId: number, index: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `${base(clanId)}/locations?page=${page(index)}&size=100`,
      serverPage(locationSchema),
      { signal },
    );
    result.content.forEach((item) => scope(item, clanId));
    return result;
  },
  async location(clanId: number, locationId: number, signal?: AbortSignal) {
    const result = scope(
      await apiDataRequest(`${base(clanId)}/locations/${id(locationId)}`, locationSchema, {
        signal,
      }),
      clanId,
    );
    if (result.id !== locationId) throw new Error('Phản hồi sai địa điểm.');
    return result;
  },
  async saveLocation(clanId: number, input: LocationInput, locationId?: number) {
    const result = scope(
      await apiDataRequest(
        `${base(clanId)}/locations${locationId ? `/${id(locationId)}` : ''}`,
        locationSchema,
        json(locationInputSchema.parse(input), locationId ? 'PATCH' : 'POST'),
      ),
      clanId,
    );
    if (locationId !== undefined && result.id !== locationId)
      throw new Error('Phản hồi sai địa điểm.');
    return result;
  },
  removeLocation(clanId: number, locationId: number) {
    return apiVoidRequest(`${base(clanId)}/locations/${id(locationId)}`, { method: 'DELETE' });
  },
  /** Map proxy: the provider key stays on the server; 2–120 characters, no line breaks. */
  placeSuggestions(input: string, signal?: AbortSignal) {
    const text = z
      .string()
      .trim()
      .min(2)
      .max(120)
      .refine((value) => !/[\r\n]/.test(value))
      .parse(input);
    return apiDataRequest(
      `/maps/places/autocomplete?input=${encodeURIComponent(text)}&limit=5`,
      z.array(placeSuggestionSchema).max(10),
      { signal },
    );
  },
  placeDetail(placeId: string, signal?: AbortSignal) {
    return apiDataRequest(
      `/maps/places/detail?placeId=${encodeURIComponent(placeSuggestionSchema.shape.placeId.parse(placeId))}`,
      placeDetailSchema,
      { signal },
    );
  },
  async members(treeId: number, index: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `/family-members?familyTreeId=${id(treeId)}&page=${page(index)}&size=100`,
      serverPage(memberOptionSchema),
      { signal },
    );
    if (result.content.some((item) => item.familyTreeId !== treeId))
      throw new Error('Phản hồi hồ sơ sai cây gia phả.');
    return result;
  },
  async anniversaryDirectory(
    clanId: number,
    filters: {
      year: number;
      month?: number;
      search?: string;
      from?: string;
      to?: string;
      page?: number;
      size?: number;
    },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({
      year: String(z.number().int().min(1900).max(2098).parse(filters.year)),
      page: String(page(filters.page ?? 0)),
      size: String(
        z
          .number()
          .int()
          .min(1)
          .max(100)
          .parse(filters.size ?? 20),
      ),
    });
    if (filters.month !== undefined)
      query.set('month', String(z.number().int().min(1).max(12).parse(filters.month)));
    if (filters.search?.trim())
      query.set('search', z.string().trim().max(120).parse(filters.search));
    if (filters.from) query.set('from', z.iso.date().parse(filters.from));
    if (filters.to) query.set('to', z.iso.date().parse(filters.to));
    return apiDataRequest(
      `${base(clanId)}/anniversaries?${query}`,
      serverPage(anniversaryDirectoryItemSchema),
      { signal },
    );
  },
  async anniversary(clanId: number, memberId: number, year: number) {
    z.number().int().min(1900).max(2098).parse(year);
    const result = await apiDataRequest(
      `${base(clanId)}/members/${id(memberId)}/anniversaries?year=${year}`,
      anniversarySchema,
    );
    if (result.memberId !== memberId || result.year !== year)
      throw new Error('Phản hồi lịch giỗ sai phạm vi.');
    return result;
  },
  async generateAnniversary(
    clanId: number,
    preview: Anniversary,
    name: string,
    time: string,
    responsibleUserId?: number | null,
  ) {
    const input = z
      .object({
        year: z.number().int().min(1900).max(2098),
        name: eventInputSchema.shape.name,
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/),
        expectedTreeVersion: serverVersion,
        expectedMemberVersion: serverVersion,
        responsibleUserId: serverId.nullable().optional(),
      })
      .parse({
        year: preview.year,
        name,
        time,
        expectedTreeVersion: preview.treeVersion,
        expectedMemberVersion: preview.memberVersion,
        ...(responsibleUserId != null ? { responsibleUserId } : {}),
      });
    const result = await apiDataRequest(
      `${base(clanId)}/members/${id(preview.memberId)}/anniversaries`,
      z.array(eventSchema),
      json(input),
    );
    result.forEach((item) => eventScope(item, clanId));
    return result;
  },
  async rules(clanId: number, eventId: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      `${event(clanId, eventId)}/notification-rules`,
      z.array(ruleSchema),
      { signal },
    );
    if (result.some((item) => item.eventId !== eventId))
      throw new Error('Phản hồi quy tắc sai sự kiện.');
    return result;
  },
  async saveRule(
    clanId: number,
    eventId: number,
    input: z.infer<typeof ruleInputSchema>,
    ruleId?: number,
  ) {
    const body = ruleInputSchema.parse(input);
    if (
      (ruleId && body.expectedVersion === undefined) ||
      (!ruleId && body.expectedVersion !== undefined)
    )
      throw new Error('Lời nhắc vừa thay đổi. Hãy tải lại rồi thử lại.');
    const result = await apiDataRequest(
      `${event(clanId, eventId)}/notification-rules${ruleId ? `/${id(ruleId)}` : ''}`,
      ruleSchema,
      json(body, ruleId ? 'PUT' : 'POST'),
    );
    if (result.eventId !== eventId || (ruleId && result.id !== ruleId))
      throw new Error('Phản hồi quy tắc sai phạm vi.');
    return result;
  },
  inbox(index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `/notifications?page=${page(index)}&size=12`,
      serverPage(notificationSchema),
      { signal },
    );
  },
  read(notificationId: number) {
    return apiVoidRequest(`/notifications/${id(notificationId)}/read`, { method: 'POST' });
  },
  preferences(signal?: AbortSignal) {
    return apiDataRequest('/notifications/preferences', z.array(preferenceSchema), { signal });
  },
  async preference(type: EventType, enabled: boolean) {
    const result = await apiDataRequest(
      `/notifications/preferences/${eventType.parse(type)}`,
      preferenceSchema,
      json({ channel: 'IN_APP', enabled: z.boolean().parse(enabled) }, 'PUT'),
    );
    if (result.eventType !== type) throw new Error('Phản hồi tùy chọn sai loại sự kiện.');
    return result;
  },
  media(clanId: number, eventId: number, index: number, signal?: AbortSignal) {
    return apiDataRequest(
      `${event(clanId, eventId)}/media?page=${page(index)}&size=12`,
      serverPage(mediaSchema),
      { signal },
    );
  },
  uploadTicket(clanId: number, eventId: number, version: number, file: File) {
    validateImage(file);
    return apiDataRequest(
      `${event(clanId, eventId)}/media/uploads`,
      uploadSchema,
      json({
        contentType: file.type,
        fileSize: file.size,
        expectedVersion: serverVersion.parse(version),
      }),
    );
  },
  finalize(clanId: number, eventId: number, uploadId: number, version: number) {
    return apiDataRequest(
      `${event(clanId, eventId)}/media/uploads/${id(uploadId)}/finalize`,
      mediaChangeSchema,
      json({ expectedVersion: serverVersion.parse(version) }),
    );
  },
  attach(clanId: number, eventId: number, assetId: number, version: number) {
    return apiDataRequest(
      `${event(clanId, eventId)}/media/${id(assetId)}`,
      mediaChangeSchema,
      json({ expectedVersion: serverVersion.parse(version) }),
    );
  },
  detach(clanId: number, eventId: number, assetId: number, version: number) {
    return apiVoidRequest(
      `${event(clanId, eventId)}/media/${id(assetId)}?expectedVersion=${serverVersion.parse(version)}`,
      { method: 'DELETE' },
    );
  },
  download(clanId: number, eventId: number, assetId: number) {
    return apiDataRequest(
      `${event(clanId, eventId)}/media/${id(assetId)}/download`,
      privateFileSchema,
    );
  },
};

export function validateImage(file: Pick<File, 'type' | 'size'>) {
  z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']).parse(file.type);
  z.number()
    .int()
    .min(1)
    .max(20 * 1024 * 1024)
    .parse(file.size);
}
/** Separate origin transport: NEVER send the application Bearer token or cookies. */
export async function privateStorageRequest(
  raw: PrivateFile,
  method: 'GET' | 'PUT',
  body?: File,
  signal?: AbortSignal,
) {
  const file = privateFileSchema.parse(raw);
  const epoch = tokenSessionEpoch();
  let blob: Blob | undefined;
  if (method === 'PUT') {
    if (!body) throw new Error('Chưa chọn tệp để truyền.');
    validateImage(body);
    await uploadSignedFile(file, body, signal);
  } else blob = await downloadSignedFile(file, signal);
  if (tokenSessionEpoch() !== epoch)
    throw new Error('Phiên tài khoản đã thay đổi. Không áp dụng kết quả tệp.');
  return new Response(blob, { status: 200 });
}
