import { z } from 'zod';

export const serverId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const serverVersion = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const eventType = z.enum(['MEMORIAL', 'CLAN_MEETING', 'CLAN_ACTIVITY', 'OTHER']);
export const eventStatus = z.enum(['DRAFT', 'PUBLISHED', 'CANCELLED']);
export type EventType = z.infer<typeof eventType>;
export const typeLabels: Record<EventType, string> = {
  MEMORIAL: 'Ngày giỗ / tưởng niệm',
  CLAN_MEETING: 'Họp dòng họ',
  CLAN_ACTIVITY: 'Sinh hoạt dòng họ',
  OTHER: 'Sự kiện khác',
};
export const statusLabels = { DRAFT: 'Bản nháp', PUBLISHED: 'Đã công bố', CANCELLED: 'Đã hủy' };
export const localDateTime = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return false;
  const [date, time] = value.split('T');
  const [hour, minute, second = 0] = time!.split(':').map(Number);
  return (
    z.iso.date().safeParse(date).success &&
    !date!.startsWith('0000') &&
    hour! < 24 &&
    minute! < 60 &&
    second! < 60
  );
}, 'Ngày giờ không hợp lệ; dùng giờ Việt Nam, không thêm Z hoặc múi giờ.');
const optionalText = z.string().nullish();
export const eventSchema = z.object({
  id: serverId,
  clanId: serverId,
  organizerId: serverId,
  branchId: serverId.nullish(),
  responsibleUserId: serverId.nullish(),
  responsibleName: optionalText,
  name: z.string(),
  description: optionalText,
  type: eventType,
  status: eventStatus,
  startTime: localDateTime.nullish(),
  endTime: localDateTime.nullish(),
  relatedMemberId: serverId.nullish(),
  relatedTreeId: serverId.nullish(),
  locationId: serverId.nullish(),
  version: serverVersion,
  timeZone: z.literal('Asia/Ho_Chi_Minh'),
  createdAt: optionalText,
  updatedAt: optionalText,
});
export type ServerEvent = z.infer<typeof eventSchema>;
export function serverPage<T extends z.ZodType>(item: T) {
  return z.object({
    content: z.array(item),
    pageNumber: z.number().int().nonnegative(),
    pageSize: z.number().int().positive(),
    totalElements: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
    last: z.boolean(),
  });
}
const name = z
  .string()
  .trim()
  .min(1, 'Nhập tên sự kiện.')
  .max(255)
  .refine(
    (value) =>
      !Array.from(value).some((character) => {
        const point = character.codePointAt(0)!;
        return point < 32 || (point >= 127 && point <= 159);
      }),
    'Tên không chứa ký tự điều khiển.',
  );
export const eventInputSchema = z
  .object({
    name,
    description: z.string().trim().max(5000).nullable(),
    type: eventType,
    startTime: localDateTime.nullable(),
    endTime: localDateTime.nullable(),
    relatedMemberId: serverId.nullable(),
    locationId: serverId.nullable(),
    responsibleUserId: serverId.nullable().optional(),
    branchId: serverId.nullable().optional(),
  })
  .strict()
  .refine((value) => !value.endTime || (!!value.startTime && value.endTime > value.startTime), {
    message: 'Giờ kết thúc phải sau giờ bắt đầu.',
    path: ['endTime'],
  });
export type EventInput = z.infer<typeof eventInputSchema>;
export const locationType = z.enum([
  'ANCESTRAL_HOUSE',
  'CLAN_TEMPLE',
  'CEMETERY',
  'HISTORICAL_SITE',
  'OTHER',
]);
export const locationVisibility = z.enum(['PUBLIC', 'MEMBERS_ONLY', 'PRIVATE']);
export const locationLabels = {
  ANCESTRAL_HOUSE: 'Nhà tổ',
  CLAN_TEMPLE: 'Nhà thờ họ',
  CEMETERY: 'Nghĩa trang',
  HISTORICAL_SITE: 'Di tích',
  OTHER: 'Khác',
};
export const visibilityLabels = {
  PUBLIC: 'Công khai (tài khoản đăng nhập)',
  MEMBERS_ONLY: 'Thành viên dòng họ',
  PRIVATE: 'Riêng chủ dòng họ',
};
export const locationInputSchema = z
  .object({
    name: z.string().trim().min(2, 'Tên địa điểm cần 2–255 ký tự.').max(255),
    locationType,
    visibility: locationVisibility,
    address: z.string().trim().max(255).nullable(),
    commune: z.string().trim().max(255).nullable(),
    district: z.string().trim().max(255).nullable(),
    province: z.string().trim().max(255).nullable(),
    description: z.string().trim().max(255).nullable(),
    latitude: z.number().finite().min(-90).max(90).nullable(),
    longitude: z.number().finite().min(-180).max(180).nullable(),
  })
  .strict()
  .refine((value) => (value.latitude === null) === (value.longitude === null), {
    message: 'Nhập cả vĩ độ và kinh độ hoặc để trống cả hai.',
    path: ['latitude'],
  });
export type LocationInput = z.infer<typeof locationInputSchema>;
export const locationSchema = z.object({
  id: serverId,
  clanId: serverId,
  name: z.string(),
  locationType,
  visibility: locationVisibility,
  address: optionalText,
  commune: optionalText,
  district: optionalText,
  province: optionalText,
  description: optionalText,
  latitude: z.number().finite().nullish(),
  longitude: z.number().finite().nullish(),
  createdAt: optionalText,
  updatedAt: optionalText,
});
export type ServerLocation = z.infer<typeof locationSchema>;
/** Address lookup through the server's map proxy; any field the provider omits arrives as null. */
export const placeSuggestionSchema = z.object({
  placeId: z.string().min(1).max(1024),
  description: optionalText,
  mainText: optionalText,
  secondaryText: optionalText,
  commune: optionalText,
  district: optionalText,
  province: optionalText,
});
export type PlaceSuggestion = z.infer<typeof placeSuggestionSchema>;
export const placeDetailSchema = z.object({
  placeId: optionalText,
  name: optionalText,
  formattedAddress: optionalText,
  commune: optionalText,
  district: optionalText,
  province: optionalText,
  latitude: z.number().finite().min(-90).max(90).nullish(),
  longitude: z.number().finite().min(-180).max(180).nullish(),
});
export type PlaceDetail = z.infer<typeof placeDetailSchema>;
export const memberOptionSchema = z.object({
  id: serverId,
  familyTreeId: serverId,
  fullName: z.string(),
  version: serverVersion,
  lifeStatus: z.string(),
});
export type MemberOption = z.infer<typeof memberOptionSchema>;
export const anniversarySchema = z.object({
  memberId: serverId,
  year: z.number().int(),
  treeVersion: serverVersion,
  memberVersion: serverVersion,
  status: z.string(),
  reason: optionalText,
  occurrences: z.array(
    z.object({ solarDate: z.iso.date(), leapMonth: z.boolean(), dayAdjusted: z.boolean() }),
  ),
});
export type Anniversary = z.infer<typeof anniversarySchema>;
export const anniversaryDirectoryItemSchema = z
  .object({
    memberId: serverId,
    treeId: serverId,
    fullName: z.string(),
    avatarUrl: z.string().nullish(),
    calendar: z.enum(['LUNAR', 'SOLAR']),
    originalMonth: z.number().int().min(1).max(12),
    originalDay: z.number().int().min(1).max(31),
    originalLeapMonth: z.boolean().nullish(),
    occurrenceYear: z.number().int().min(1900).max(2098),
    solarDate: z.iso.date(),
    leapMonth: z.boolean(),
    dayAdjusted: z.boolean(),
    creationStatus: z.enum(['CREATED', 'NOT_VISIBLE_OR_NOT_CREATED']),
    eventId: serverId.nullish(),
    eventStatus: eventStatus.nullish(),
  })
  .refine((item) =>
    item.creationStatus === 'CREATED'
      ? item.eventId != null && item.eventStatus != null
      : item.eventId == null && item.eventStatus == null,
  );
export type AnniversaryDirectoryItem = z.infer<typeof anniversaryDirectoryItemSchema>;

export const ruleSchema = z.object({
  id: serverId,
  eventId: serverId,
  name: z.string(),
  triggerBeforeMinutes: z.number().int().min(0).max(43200),
  channel: z.literal('IN_APP'),
  enabled: z.boolean(),
  version: serverVersion,
});
export type ReminderRule = z.infer<typeof ruleSchema>;
export const ruleInputSchema = z
  .object({
    name,
    triggerBeforeMinutes: z.number().int().min(0).max(43200),
    channel: z.literal('IN_APP'),
    enabled: z.boolean(),
    expectedEventVersion: serverVersion,
    expectedVersion: serverVersion.optional(),
  })
  .strict();
export const notificationSchema = z.object({
  id: serverId,
  eventId: serverId,
  title: z.string(),
  status: z.enum(['PENDING', 'SENT', 'FAILED', 'READ']),
  createdAt: z.string(),
});
export const preferenceSchema = z.object({
  eventType,
  channel: z.literal('IN_APP'),
  enabled: z.boolean(),
});
export const mediaSchema = z.object({
  id: serverId,
  mediaType: z.string(),
  mimeType: z.string(),
  fileSize: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  createdAt: z.string(),
});
export const privateFileSchema = z.object({
  url: z.url(),
  httpMethod: z.enum(['PUT', 'GET']),
  expiresAt: z.iso.datetime({ offset: true }),
  requiredHeaders: z.record(z.string(), z.string()),
});
export type PrivateFile = z.infer<typeof privateFileSchema>;
export const uploadSchema = z.object({
  uploadId: serverId,
  eventVersion: serverVersion,
  file: privateFileSchema,
});
export const mediaChangeSchema = z.object({ eventVersion: serverVersion, media: mediaSchema });

/** Keep the server's wall-clock representation. Never run it through Date/toISOString. */
export function fromDateTimeInput(value: string) {
  return value ? localDateTime.parse(value.length === 16 ? `${value}:00` : value) : null;
}
export { vietnamWallClock } from '@/shared/lib/vietnam-time';
/** Calendar date parts of a server wall-clock time, without converting time zones. */
export function eventDateParts(value?: string | null) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value ?? '');
  return match
    ? {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
        time: `${match[4]}:${match[5]}`,
        key: `${match[1]}-${match[2]}-${match[3]}`,
      }
    : null;
}
const weekdays = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
/** “Thứ Bảy”, computed on the calendar date itself; null without a usable date. */
export function eventWeekday(value?: string | null) {
  const date = eventDateParts(value);
  if (!date) return null;
  return weekdays[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()] ?? null;
}
/** “Thứ Bảy, 31/10/2026 · 08:00” — weekday computed on the calendar date itself. */
export function formatEventLong(value?: string | null) {
  const date = eventDateParts(value);
  if (!date) return value ? 'Ngày chưa xác định' : 'Chưa ấn định thời gian';
  return `${eventWeekday(value)}, ${String(date.day).padStart(2, '0')}/${String(date.month).padStart(2, '0')}/${date.year} · ${date.time}`;
}
export function formatEventTime(value?: string | null) {
  if (!value) return 'Chưa ấn định';
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  return match
    ? `${match[3]}/${match[2]}/${match[1]} · ${match[4]}:${match[5]}`
    : 'Ngày chưa xác định';
}
export function eventProblem(error: unknown) {
  return error instanceof Error ? error.message : 'Chưa thực hiện được. Vui lòng thử lại.';
}
