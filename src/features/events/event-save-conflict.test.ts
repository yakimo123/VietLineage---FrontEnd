import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { events } from './data';
import {
  assertEventSaveBaseline,
  createEventSaveBaseline,
  EventSaveConflictError,
} from './event-save-conflict';
import { localEventRepository, readLocalEvents } from './api/mock-adapter';
import { participantRepository, readParticipantResponse } from './participants-repository';
import type { EventFormValues } from './schema';

const event = events.find((record) => record.id === 'gio-to-2026')!;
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

describe('event edit concurrency baseline', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ignores derived RSVP totals and invitation order, but not a changed invitation set', () => {
    const initial = { ...event, invitedMemberIds: ['hung', 'ha'] };
    const baseline = createEventSaveBaseline(initial);
    expect(() =>
      assertEventSaveBaseline(
        { ...initial, attendeeCount: 300, invitedMemberIds: ['ha', 'hung', 'hung'] },
        baseline,
      ),
    ).not.toThrow();
    expect(() =>
      assertEventSaveBaseline({ ...initial, invitedMemberIds: ['ha'] }, baseline),
    ).toThrow(EventSaveConflictError);
  });

  it.each([
    { title: 'Tên đã được sửa' },
    { agenda: [] },
    { publication: 'draft' as const },
    { materials: [{ id: 'new', name: 'Nội dung mới.pdf', type: 'application/pdf', size: 128 }] },
  ])('rejects a changed editable configuration: %j', (change) => {
    expect(() =>
      assertEventSaveBaseline({ ...event, ...change }, createEventSaveBaseline(event)),
    ).toThrow(EventSaveConflictError);
  });

  it('rejects stale event edits without dropping newer invitations or their RSVP', async () => {
    const saved = await localEventRepository.save(input, 'published');
    const baseline = createEventSaveBaseline(saved);
    participantRepository.save(saved.id, [
      { memberId: 'hung', response: 'pending', companions: 0, updatedAt: null },
      {
        memberId: 'ha',
        response: 'attending',
        companions: 2,
        updatedAt: '2026-10-14T05:00:00Z',
      },
    ]);
    await expect(
      localEventRepository.save(
        { ...input, title: 'Bản sửa chưa được ghi đè' },
        'published',
        saved.id,
        baseline,
      ),
    ).rejects.toThrow(EventSaveConflictError);
    expect(readLocalEvents().find((record) => record.id === saved.id)?.title).toBe(input.title);
    expect(readParticipantResponse(saved.id, 'ha')?.companions).toBe(2);
  });

  it('allows a title edit after an invited member RSVP changes and preserves that latest response', async () => {
    const saved = await localEventRepository.save(input, 'published');
    const baseline = createEventSaveBaseline(saved);
    participantRepository.save(saved.id, [
      {
        memberId: 'hung',
        response: 'attending',
        companions: 3,
        updatedAt: '2026-10-14T05:00:00Z',
      },
    ]);
    const updated = await localEventRepository.save(
      { ...input, title: 'Tên mới giữ phản hồi mới nhất' },
      'published',
      saved.id,
      baseline,
    );
    expect(updated.title).toBe('Tên mới giữ phản hồi mới nhất');
    expect(updated.attendeeCount).toBe(4);
    expect(readParticipantResponse(saved.id, 'hung')?.companions).toBe(3);
  });
});
