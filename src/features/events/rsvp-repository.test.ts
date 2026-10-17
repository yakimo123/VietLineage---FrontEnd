import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { localEventRepository, readLocalEvents } from './api/mock-adapter';
import { participantRepository, readParticipantResponse } from './participants-repository';
import { EventRsvpUnavailableError, saveEventRsvp } from './rsvp-repository';
import type { EventFormValues } from './schema';

const account = vi.hoisted(() => ({ user: null as AuthUser | null }));
vi.mock('@/features/auth/api/offline-accounts', () => ({
  getActiveLocalUser: () => account.user,
}));
const user: AuthUser = {
  id: 'member-account',
  fullName: 'Thành viên được mời',
  email: 'member@example.test',
  clanId: 'nguyen-dinh',
  role: 'member',
  memberId: 'hung',
};
const input: EventFormValues = {
  title: 'Buổi gặp riêng',
  category: 'Cuộc họp',
  date: '2026-10-25',
  endDate: '2026-10-25',
  startTime: '08:00',
  endTime: '10:00',
  allDay: false,
  location: 'Nhà văn hóa',
  address: '',
  organizer: 'Ban liên lạc',
  description: '',
  visibility: 'private',
  invitedMemberIds: ['hung', 'ha'],
  agenda: [],
  materials: [],
};

describe('RSVP uses current access, schedule and account at the local write', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-14T05:00:00Z'));
    account.user = user;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('cannot reinstate an invitation removed after the member opened the page', async () => {
    const event = await localEventRepository.save(input, 'published');
    await localEventRepository.save({ ...input, invitedMemberIds: ['ha'] }, 'published', event.id);
    expect(() =>
      saveEventRsvp(event.id, user.id, { response: 'attending', companions: 2 }),
    ).toThrow(EventRsvpUnavailableError);
    expect(readParticipantResponse(event.id, 'hung')).toBeNull();
    expect(readLocalEvents().find((item) => item.id === event.id)?.invitedMemberIds).toEqual([
      'ha',
    ]);
  });

  it.each(['past', 'draft'] as const)('cannot RSVP after the event becomes %s', async (state) => {
    const event = await localEventRepository.save(input, 'published');
    await localEventRepository.save(
      state === 'past' ? { ...input, date: '2026-10-01', endDate: '2026-10-01' } : input,
      state === 'draft' ? 'draft' : 'published',
      event.id,
    );
    expect(() =>
      saveEventRsvp(event.id, user.id, { response: 'attending', companions: 0 }),
    ).toThrow(EventRsvpUnavailableError);
    expect(readParticipantResponse(event.id, 'hung')).toBeNull();
  });

  it('derives only the current account participant identity and preserves other responses', async () => {
    const event = await localEventRepository.save(input, 'published');
    participantRepository.save(event.id, [
      { memberId: 'hung', response: 'pending', companions: 0, updatedAt: null },
      { memberId: 'ha', response: 'attending', companions: 3, updatedAt: '2026-10-14T04:00:00Z' },
    ]);
    const record = saveEventRsvp(event.id, user.id, { response: 'attending', companions: 2 });
    expect(record.updatedAt).toBe('2026-10-14T05:00:00.000Z');
    expect(readParticipantResponse(event.id, 'hung')?.companions).toBe(2);
    expect(readParticipantResponse(event.id, 'ha')?.companions).toBe(3);
  });

  it('rejects an expired or different active account', async () => {
    const event = await localEventRepository.save(input, 'published');
    account.user = null;
    expect(() =>
      saveEventRsvp(event.id, user.id, { response: 'attending', companions: 0 }),
    ).toThrow('Phiên tài khoản');
    account.user = { ...user, id: 'other-account' };
    expect(() =>
      saveEventRsvp(event.id, user.id, { response: 'attending', companions: 0 }),
    ).toThrow('Phiên tài khoản');
    expect(readParticipantResponse(event.id, 'hung')).toBeNull();
  });

  it('lets a current non-invited member RSVP to an open clan event without borrowing someone else identity', async () => {
    account.user = { ...user, memberId: undefined };
    const event = await localEventRepository.save(
      { ...input, visibility: 'members', invitedMemberIds: [] },
      'published',
    );
    saveEventRsvp(event.id, user.id, { response: 'attending', companions: 1 });
    expect(readParticipantResponse(event.id, `account:${user.id}`)?.companions).toBe(1);
    expect(readParticipantResponse(event.id, 'hung')).toBeNull();
  });
});
