import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  participantRepository,
  ParticipantConflictError,
  readSavedParticipants,
  type EventParticipant,
} from './participants-repository';

const initial: EventParticipant[] = [
  { memberId: 'hung', response: 'pending', companions: 0, updatedAt: null },
  { memberId: 'ha', response: 'pending', companions: 0, updatedAt: null },
];
const attended = (memberId: string): EventParticipant => ({
  memberId,
  response: 'attending',
  companions: 2,
  updatedAt: '2026-10-12T08:00:00Z',
});

describe('local participant form conflict protection', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('does not overwrite a newer RSVP when a manager saves an old form snapshot', () => {
    participantRepository.save('event', initial);
    const baseline = participantRepository.list('event', []);
    participantRepository.save('event', [initial[0]!, attended('ha')]);
    expect(() =>
      participantRepository.save('event', [attended('hung'), initial[1]!], baseline),
    ).toThrow(ParticipantConflictError);
    expect(readSavedParticipants('event')).toEqual([initial[0], attended('ha')]);
  });

  it('does not resurrect invitations removed after the form was opened', () => {
    participantRepository.save('event', initial);
    const baseline = participantRepository.list('event', []);
    participantRepository.syncInvitations('event', ['ha']);
    expect(() => participantRepository.save('event', initial, baseline)).toThrow(
      ParticipantConflictError,
    );
    expect(readSavedParticipants('event')?.map((record) => record.memberId)).toEqual(['ha']);
  });

  it('allows the initial invitation snapshot when no responses have been persisted', () => {
    const baseline = participantRepository.list('event', ['hung', 'ha']);
    participantRepository.save('event', [attended('hung'), initial[1]!], baseline);
    expect(readSavedParticipants('event')?.[0]).toEqual(attended('hung'));
  });

  it('does not treat row ordering alone as a response conflict', () => {
    participantRepository.save('event', initial);
    const baseline = participantRepository.list('event', []);
    participantRepository.save('event', [...initial].reverse());
    expect(() =>
      participantRepository.save('event', [attended('hung'), initial[1]!], baseline),
    ).not.toThrow();
  });
});
