import { describe, expect, it } from 'vitest';
import {
  eventInputSchema,
  eventSchema,
  formatEventTime,
  fromDateTimeInput,
  localDateTime,
  locationInputSchema,
  notificationSchema,
  preferenceSchema,
  ruleInputSchema,
} from './model';

const event = {
  name: 'Họp gia đình',
  description: null,
  type: 'CLAN_MEETING' as const,
  startTime: '2027-01-30T10:00:00',
  endTime: '2027-01-30T12:00:00',
  relatedMemberId: null,
  locationId: null,
};
const location = {
  name: 'Nhà thờ họ',
  locationType: 'CLAN_TEMPLE' as const,
  visibility: 'PRIVATE' as const,
  address: null,
  commune: null,
  district: null,
  province: null,
  description: null,
  latitude: null,
  longitude: null,
};
describe('native event/time/location/notification contracts', () => {
  it('keeps Vietnam wall-clock seconds without converting to UTC', () => {
    expect(fromDateTimeInput('2027-01-30T10:00')).toBe('2027-01-30T10:00:00');
    expect(formatEventTime('2027-01-30T10:00:00')).toBe('30/01/2027 · 10:00');
    expect(fromDateTimeInput('')).toBeNull();
    expect(formatEventTime(null)).toBe('Chưa ấn định');
  });
  it.each([
    '2027-01-30T10:00:00Z',
    '2027-01-30T10:00:00+07:00',
    '2027-02-29T10:00:00',
    '2027-01-30T24:00:00',
    '2027-01-30T10:60:00',
    '0000-01-01T10:00:00',
    '2027-01-30T10:00:00.111',
  ])('rejects invalid or offset-bearing LocalDateTime %s', (value) => {
    expect(localDateTime.safeParse(value).success).toBe(false);
  });
  it('permits a draft without a schedule, rejects missing start before an end', () => {
    expect(eventInputSchema.safeParse({ ...event, startTime: null, endTime: null }).success).toBe(
      true,
    );
    expect(eventInputSchema.safeParse({ ...event, startTime: null }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...event, endTime: event.startTime }).success).toBe(false);
  });
  it('does not accept mock-only event fields or unsafe reference IDs', () => {
    expect(eventInputSchema.safeParse({ ...event, attendeeCount: 10 }).success).toBe(false);
    expect(
      eventInputSchema.safeParse({ ...event, relatedMemberId: Number.MAX_SAFE_INTEGER + 1 })
        .success,
    ).toBe(false);
    expect(eventInputSchema.safeParse({ ...event, name: '\u0001Họp' }).success).toBe(false);
  });
  it('preserves cancelled and structured server timezone; no implicit published fallback', () => {
    const response = {
      ...event,
      id: 5,
      clanId: 2,
      organizerId: 1,
      status: 'CANCELLED',
      version: 4,
      timeZone: 'Asia/Ho_Chi_Minh',
    };
    expect(eventSchema.parse(response).status).toBe('CANCELLED');
    expect(eventSchema.safeParse({ ...response, timeZone: 'UTC' }).success).toBe(false);
  });
  it('validates paired finite coordinates and exact enum values', () => {
    expect(locationInputSchema.safeParse(location).success).toBe(true);
    expect(locationInputSchema.safeParse({ ...location, latitude: 10 }).success).toBe(false);
    expect(
      locationInputSchema.safeParse({ ...location, latitude: 10, longitude: 106 }).success,
    ).toBe(true);
    expect(
      locationInputSchema.safeParse({ ...location, latitude: Infinity, longitude: 106 }).success,
    ).toBe(false);
    expect(locationInputSchema.safeParse({ ...location, visibility: 'guest' }).success).toBe(false);
  });
  it('requires IN_APP rather than pretending email/SMS rules work', () => {
    const rule = {
      name: 'Nhắc trước',
      triggerBeforeMinutes: 1440,
      enabled: true,
      expectedEventVersion: 3,
      channel: 'IN_APP',
    };
    expect(ruleInputSchema.safeParse(rule).success).toBe(true);
    expect(ruleInputSchema.safeParse({ ...rule, channel: 'EMAIL' }).success).toBe(false);
    expect(ruleInputSchema.safeParse({ ...rule, triggerBeforeMinutes: 43201 }).success).toBe(false);
    expect(
      preferenceSchema.safeParse({ eventType: 'MEMORIAL', channel: 'IN_APP', enabled: false })
        .success,
    ).toBe(true);
  });
  it('uses real notification lifecycle rather than the mock read boolean', () => {
    expect(
      notificationSchema.safeParse({
        id: 2,
        eventId: 6,
        title: 'Lời nhắc',
        status: 'SENT',
        createdAt: '2027-01-30T10:00:00',
      }).success,
    ).toBe(true);
    expect(
      notificationSchema.safeParse({ id: 2, eventId: 6, title: 'Lời nhắc', read: false }).success,
    ).toBe(false);
  });
});
