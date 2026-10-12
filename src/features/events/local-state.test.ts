import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localEventRepository, readLocalEvents } from './api/mock-adapter';
import { participantRepository, readParticipantResponse } from './participants-repository';
import type { EventParticipant } from './participants-repository';
import type { EventFormValues } from './schema';
import { canViewEvent } from './access';
import { events } from './data';

const prefix = 'vietlineage.demo.v1.';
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
  invitedMemberIds: ['hung'],
  agenda: [],
  materials: [],
};
const response: EventParticipant = {
  memberId: 'hung',
  response: 'attending',
  companions: 2,
  updatedAt: '2026-10-12T08:00:00Z',
};

describe('atomic local event and invitation storage', () => {
  let values: Map<string, string>;
  let setItem: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    values = new Map();
    setItem = vi.fn((key: string, value: string) => values.set(key, value));
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('commits a new event and invitation list in exactly one write', async () => {
    const event = await localEventRepository.save(input, 'published');
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(readLocalEvents().find((item) => item.id === event.id)?.invitedMemberIds).toEqual([
      'hung',
    ]);
    expect(participantRepository.list(event.id, [])).toEqual([
      { memberId: 'hung', response: 'pending', companions: 0, updatedAt: null },
    ]);
  });

  it('does not leave a phantom event when storage refuses the commit', async () => {
    setItem.mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    await expect(localEventRepository.save(input, 'published')).rejects.toThrow('Không lưu');
    expect(readLocalEvents().some((event) => event.title === input.title)).toBe(false);
    expect(values.size).toBe(0);
  });

  it('keeps both old event fields and responses after a rejected invitation edit', async () => {
    const event = await localEventRepository.save(input, 'published');
    participantRepository.save(event.id, [response]);
    const before = values.get(`${prefix}events.state`);
    setItem.mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    await expect(
      localEventRepository.save(
        { ...input, title: 'Tên mới chưa lưu', invitedMemberIds: ['ha'] },
        'published',
        event.id,
      ),
    ).rejects.toThrow('Không lưu');
    expect(values.get(`${prefix}events.state`)).toBe(before);
    expect(readLocalEvents().find((item) => item.id === event.id)?.title).toBe(input.title);
    expect(readParticipantResponse(event.id, 'hung')?.companions).toBe(2);
  });

  it('reconciles invitations atomically without losing retained responses', async () => {
    const event = await localEventRepository.save(input, 'published');
    participantRepository.save(event.id, [response]);
    await localEventRepository.save(
      { ...input, invitedMemberIds: ['hung', 'ha'] },
      'published',
      event.id,
    );
    expect(readParticipantResponse(event.id, 'hung')?.companions).toBe(2);
    await localEventRepository.save({ ...input, invitedMemberIds: ['ha'] }, 'published', event.id);
    const stored = readLocalEvents().find((item) => item.id === event.id)!;
    expect(stored.invitedMemberIds).toEqual(['ha']);
    expect(stored.attendeeCount).toBe(0);
    expect(readParticipantResponse(event.id, 'hung')).toBeNull();
    expect(
      canViewEvent(stored, {
        id: 'hung-account',
        fullName: 'Hùng',
        email: 'hung@example.test',
        role: 'member',
        memberId: 'hung',
        clanId: 'nguyen-dinh',
      }),
    ).toBe(false);
  });

  it('reads old event and response keys without rewriting or dropping other legacy responses', async () => {
    const legacyEvent = { ...events[0]!, id: 'legacy-event' };
    values.set(`${prefix}events.records`, JSON.stringify([legacyEvent]));
    values.set(`${prefix}event-participants:legacy-event`, JSON.stringify([response]));
    values.set(`${prefix}event-participants:other-event`, JSON.stringify([response]));
    expect(readLocalEvents().find((item) => item.id === legacyEvent.id)).toBeDefined();
    expect(readParticipantResponse('legacy-event', 'hung')?.companions).toBe(2);
    expect(setItem).not.toHaveBeenCalled();
    await localEventRepository.save(input, 'draft');
    expect(readLocalEvents().find((item) => item.id === legacyEvent.id)).toBeDefined();
    expect(readParticipantResponse('other-event', 'hung')?.companions).toBe(2);
    expect(values.has(`${prefix}events.records`)).toBe(true);
  });

  it('saving an RSVP preserves all saved events and responses belonging to other events', async () => {
    const first = await localEventRepository.save(input, 'published');
    const second = await localEventRepository.save(
      { ...input, title: 'Buổi gặp thứ hai' },
      'draft',
    );
    participantRepository.save(first.id, [response]);
    participantRepository.save(second.id, [{ ...response, companions: 1 }]);
    expect(
      readLocalEvents().filter((item) => [first.id, second.id].includes(item.id)),
    ).toHaveLength(2);
    expect(readParticipantResponse(first.id, 'hung')?.companions).toBe(2);
    expect(readParticipantResponse(second.id, 'hung')?.companions).toBe(1);
  });
});
