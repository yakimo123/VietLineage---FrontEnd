import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
const apiVoidRequest = vi.hoisted(() => vi.fn());
const tokenSessionEpoch = vi.hoisted(() => vi.fn(() => 5));
vi.mock('@/shared/api/client', () => ({ apiDataRequest, apiVoidRequest }));
vi.mock('@/shared/api/token-session', () => ({ tokenSessionEpoch }));
import {
  backendEventsRepository as repository,
  privateStorageRequest,
  validateImage,
} from './repository';
const data = {
  id: 5,
  clanId: 2,
  organizerId: 9,
  name: 'Họp gia đình',
  type: 'CLAN_MEETING',
  status: 'DRAFT',
  version: 3,
  timeZone: 'Asia/Ho_Chi_Minh',
  startTime: '2027-01-30T10:00:00',
};
const input = {
  name: 'Họp gia đình',
  description: null,
  type: 'CLAN_MEETING' as const,
  startTime: '2027-01-30T10:00:00',
  endTime: null,
  relatedMemberId: null,
  locationId: null,
};
const ticket = {
  url: 'https://storage.example.test/private?signature=fake',
  httpMethod: 'PUT' as const,
  expiresAt: '2099-01-01T00:00:00Z',
  requiredHeaders: { 'Content-Type': 'image/png' },
};
describe('BE event/notification adapter boundaries', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_STORAGE_ALLOWED_ORIGINS', 'https://storage.example.test');
    apiDataRequest.mockReset().mockResolvedValue(data);
    apiVoidRequest.mockReset().mockResolvedValue(undefined);
    tokenSessionEpoch.mockReset().mockReturnValue(5);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it('sends branch only on create and preserves it through edits', async () => {
    await repository.create(2, { ...input, branchId: 7 });
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body).branchId).toBe(7);
    await repository.update(2, 5, 3, { ...input, branchId: 7 });
    expect(JSON.parse(apiDataRequest.mock.calls[1][2].body)).not.toHaveProperty('branchId');
  });
  it('keeps announcements retry-safe with the same version and key', async () => {
    apiDataRequest.mockResolvedValue({ eventId: 5, eventVersion: 3 });
    await repository.announce(2, 5, 3, 'notice-test-123');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedEventVersion: 3,
      idempotencyKey: 'notice-test-123',
    });
  });
  it('uses explicit body and expectedVersion for PATCH without mock fields', async () => {
    await repository.update(2, 5, 3, input);
    expect(apiDataRequest).toHaveBeenCalledWith('/clans/2/events/5', expect.anything(), {
      method: 'PATCH',
      body: JSON.stringify({ expectedVersion: 3, ...input }),
    });
  });
  it.each(['publish', 'cancel'] as const)(
    'uses real %s lifecycle version command',
    async (action) => {
      await repository.transition(2, 5, 3, action);
      expect(apiDataRequest.mock.calls[0][0]).toBe(`/clans/2/events/5/${action}`);
      expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({ expectedVersion: 3 });
    },
  );
  it('DELETE version belongs to query, never JSON body', async () => {
    await repository.remove(2, 5, 3);
    expect(apiVoidRequest).toHaveBeenCalledWith('/clans/2/events/5?expectedVersion=3', {
      method: 'DELETE',
    });
  });
  it('sends native filters and cancellation without unrecognized query keys', async () => {
    apiDataRequest.mockResolvedValueOnce({ content: [data] });
    const signal = new AbortController().signal;
    await repository.list(2, 1, { status: 'DRAFT', type: 'CLAN_MEETING' }, signal);
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/clans/2/events?page=1&size=12&type=CLAN_MEETING&status=DRAFT',
    );
    expect(apiDataRequest.mock.calls[0][2]).toEqual({ signal });
  });
  it('refuses list/detail writes returned for a different clan or event', async () => {
    apiDataRequest.mockResolvedValueOnce({ content: [{ ...data, clanId: 3 }] });
    await expect(repository.list(2, 0)).rejects.toThrow('không thuộc dòng họ');
    apiDataRequest.mockResolvedValueOnce({ ...data, id: 99 });
    await expect(repository.detail(2, 5)).rejects.toThrow('sai sự kiện');
    apiDataRequest.mockResolvedValueOnce({ ...data, clanId: 3 });
    await expect(repository.create(2, input)).rejects.toThrow('không thuộc dòng họ');
  });
  it('propagates denial/503/conflict without mock fallback or retry mutation', async () => {
    const denied = new Error('403');
    apiDataRequest.mockRejectedValueOnce(denied);
    await expect(repository.detail(2, 5)).rejects.toBe(denied);
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
  it('rejects unsafe IDs and versions before request', async () => {
    expect(() => repository.remove(2, Number.MAX_SAFE_INTEGER + 1, 3)).toThrow();
    await expect(repository.update(2, 5, -1, input)).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
    expect(apiVoidRequest).not.toHaveBeenCalled();
  });
  it('reads numeric member IDs from selected server tree with scope validation', async () => {
    apiDataRequest.mockResolvedValueOnce({ content: [{ id: 4, familyTreeId: 8 }] });
    await repository.members(8, 2);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/family-members?familyTreeId=8&page=2&size=100');
    apiDataRequest.mockResolvedValueOnce({ content: [{ id: 4, familyTreeId: 9 }] });
    await expect(repository.members(8, 0)).rejects.toThrow('sai cây');
  });
  it('reads anniversary directory using real clan-scoped filters and abort signal', async () => {
    const signal = new AbortController().signal;
    apiDataRequest.mockResolvedValueOnce({ content: [], totalElements: 0 });
    await repository.anniversaryDirectory(
      2,
      {
        year: 2026,
        month: 12,
        page: 1,
        size: 10,
        search: 'Nguyễn',
      },
      signal,
    );
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/clans/2/anniversaries?year=2026&page=1&size=10&month=12&search=Nguy%E1%BB%85n',
    );
    expect(apiDataRequest.mock.calls[0][2]).toEqual({ signal });
    apiDataRequest.mockClear();
    await expect(repository.anniversaryDirectory(2, { year: 2026, month: 13 })).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('generates anniversary with tree/member versions from preview', async () => {
    apiDataRequest.mockResolvedValueOnce([data]);
    await repository.generateAnniversary(
      2,
      {
        memberId: 10,
        year: 2027,
        memberVersion: 11,
        treeVersion: 12,
        status: 'READY',
        occurrences: [],
      },
      'Giỗ ông',
      '08:00:00',
    );
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/members/10/anniversaries');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      year: 2027,
      name: 'Giỗ ông',
      time: '08:00:00',
      expectedTreeVersion: 12,
      expectedMemberVersion: 11,
    });
  });
  it('keeps a coordinator account distinct from the deceased profile when generating a memorial', async () => {
    apiDataRequest.mockResolvedValueOnce([data]);
    await repository.generateAnniversary(
      2,
      {
        memberId: 10,
        year: 2027,
        memberVersion: 11,
        treeVersion: 12,
        status: 'READY',
        occurrences: [],
      },
      'Giỗ ông',
      '08:00:00',
      700,
    );
    const [path, , request] = apiDataRequest.mock.calls[0];
    expect(path).toBe('/clans/2/members/10/anniversaries');
    expect(JSON.parse(request.body)).toMatchObject({
      responsibleUserId: 700,
      expectedMemberVersion: 11,
      expectedTreeVersion: 12,
    });
    apiDataRequest.mockClear();
    await expect(repository.responsibleCandidates(2, -1)).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('checks anniversary scope instead of accepting another member preview', async () => {
    apiDataRequest.mockResolvedValueOnce({ memberId: 11, year: 2027 });
    await expect(repository.anniversary(2, 10, 2027)).rejects.toThrow('sai phạm vi');
  });
  it('keeps rule version separate from event version and requires it on PUT', async () => {
    apiDataRequest.mockResolvedValueOnce({ eventId: 5, id: 6 });
    const rule = {
      name: 'Nhắc trước',
      triggerBeforeMinutes: 60,
      channel: 'IN_APP' as const,
      enabled: true,
      expectedEventVersion: 3,
      expectedVersion: 7,
    };
    await repository.saveRule(2, 5, rule, 6);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/events/5/notification-rules/6');
    expect(apiDataRequest.mock.calls[0][2]).toEqual({ method: 'PUT', body: JSON.stringify(rule) });
    await expect(
      repository.saveRule(2, 5, { ...rule, expectedVersion: undefined }, 6),
    ).rejects.toThrow('Lời nhắc vừa thay đổi');
  });
  it('does not add clan filter or body to individual notification mark-read', async () => {
    await repository.inbox(1);
    await repository.read(15);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/notifications?page=1&size=12');
    expect(apiVoidRequest).toHaveBeenCalledWith('/notifications/15/read', { method: 'POST' });
  });
  it('uses event type preference with channel IN_APP, not broad mock flags', async () => {
    apiDataRequest.mockResolvedValueOnce({ eventType: 'MEMORIAL' });
    await repository.preference('MEMORIAL', false);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/notifications/preferences/MEMORIAL');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      channel: 'IN_APP',
      enabled: false,
    });
  });
  it('creates private upload ticket without filename/object key/client owner', async () => {
    const file = new File(['image'], 'person.png', { type: 'image/png' });
    await repository.uploadTicket(2, 5, 3, file);
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      contentType: 'image/png',
      fileSize: 5,
      expectedVersion: 3,
    });
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/events/5/media/uploads');
  });
  it('uses ticket version for finalize, query for detach and explicit attach', async () => {
    await repository.finalize(2, 5, 50, 4);
    await repository.detach(2, 5, 70, 5);
    await repository.attach(2, 5, 70, 6);
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/events/5/media/uploads/50/finalize');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({ expectedVersion: 4 });
    expect(apiVoidRequest.mock.calls[0]).toEqual([
      '/clans/2/events/5/media/70?expectedVersion=5',
      { method: 'DELETE' },
    ]);
    expect(JSON.parse(apiDataRequest.mock.calls[1][2].body)).toEqual({ expectedVersion: 6 });
  });
  it('storage transport omits Bearer/cookies, redirect and referrer, honors required headers', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetcher);
    await privateStorageRequest(
      ticket,
      'PUT',
      new File(['image'], 'image.png', { type: 'image/png' }),
    );
    const options = fetcher.mock.calls[0][1];
    expect(options.credentials).toBe('omit');
    expect(options.redirect).toBe('error');
    expect(options.referrerPolicy).toBe('no-referrer');
    expect(options.headers.has('Authorization')).toBe(false);
    expect(options.headers.get('Content-Type')).toBe('image/png');
  });
  it.each([
    { ...ticket, requiredHeaders: { Authorization: 'Bearer leaked' } },
    { ...ticket, url: 'http://external.example.test/upload' },
    { ...ticket, expiresAt: '2000-01-01T00:00:00Z' },
    { ...ticket, url: 'https://person:password@storage.example.test/upload' },
  ])('refuses unsafe or expired signed file tickets', async (unsafe) => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    await expect(
      privateStorageRequest(unsafe, 'PUT', new File(['image'], 'image.png', { type: 'image/png' })),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('discards storage response when identity changed during transfer', async () => {
    tokenSessionEpoch.mockReturnValueOnce(5).mockReturnValueOnce(6);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })));
    await expect(
      privateStorageRequest(ticket, 'PUT', new File(['image'], 'image.png', { type: 'image/png' })),
    ).rejects.toThrow('Phiên tài khoản');
  });
  it('does not claim a storage transfer succeeded after provider denial', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })));
    await expect(
      privateStorageRequest(ticket, 'PUT', new File(['image'], 'image.png', { type: 'image/png' })),
    ).rejects.toThrow('Chưa xác nhận');
  });
  it('validates exact image types and 20MB backend policy before upload', () => {
    expect(() => validateImage({ type: 'image/png', size: 20 * 1024 * 1024 })).not.toThrow();
    expect(() => validateImage({ type: 'application/pdf', size: 5 })).toThrow();
    expect(() => validateImage({ type: 'image/png', size: 20 * 1024 * 1024 + 1 })).toThrow();
  });
  it('looks addresses up through the map proxy with encoded, bounded input', async () => {
    apiDataRequest.mockResolvedValue([]);
    await repository.placeSuggestions('  Nhà thờ họ Lê, Can Lộc & Hà Tĩnh ');
    expect(apiDataRequest.mock.calls[0][0]).toBe(
      '/maps/places/autocomplete?input=Nh%C3%A0%20th%E1%BB%9D%20h%E1%BB%8D%20L%C3%AA%2C%20Can%20L%E1%BB%99c%20%26%20H%C3%A0%20T%C4%A9nh&limit=5',
    );
    // A provider place ID may carry "/", "=" or "+", which must survive the round trip.
    await repository.placeDetail('ab/c+d=');
    expect(apiDataRequest.mock.calls[1][0]).toBe('/maps/places/detail?placeId=ab%2Fc%2Bd%3D');
    expect(() => repository.placeSuggestions('a')).toThrow();
    expect(() => repository.placeSuggestions('Nhà thờ\nhọ Lê')).toThrow();
    expect(() => repository.placeSuggestions('x'.repeat(121))).toThrow();
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
  });
});
