import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { canViewEvent, eventParticipantId } from './access';
import { events } from './data';
import { participantRepository, readParticipantResponse } from './participants-repository';

const member: AuthUser = {
  id: 'account-one',
  fullName: 'Thành viên Một',
  email: 'one@example.test',
  role: 'member',
  clanId: 'nguyen-dinh',
};
describe('quyền sự kiện và phản hồi theo tài khoản', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('không mượn hồ sơ An cho tài khoản chưa liên kết thành viên', () => {
    expect(eventParticipantId(member)).toBe('account:account-one');
    expect(eventParticipantId({ ...member, memberId: 'ha' })).toBe('ha');
    expect(eventParticipantId(null)).toBeNull();
  });
  it('bản nháp và lời mời riêng không lộ cho thành viên khác', () => {
    const event = events[1]!;
    expect(canViewEvent({ ...event, publication: 'draft' }, member)).toBe(false);
    expect(canViewEvent({ ...event, publication: 'draft' }, { ...member, role: 'manager' })).toBe(
      true,
    );
    expect(
      canViewEvent({ ...event, visibility: 'private', invitedMemberIds: ['an'] }, member),
    ).toBe(false);
    expect(
      canViewEvent(
        { ...event, visibility: 'private', invitedMemberIds: ['account:account-one'] },
        member,
      ),
    ).toBe(true);
    expect(canViewEvent(event, null)).toBe(false);
  });
  it('phản hồi người thứ nhất không trở thành phản hồi người thứ hai', () => {
    participantRepository.save('event-identity', [
      {
        memberId: 'account:account-one',
        displayName: member.fullName,
        response: 'attending',
        companions: 2,
        updatedAt: '2026-10-11T00:00:00Z',
      },
    ]);
    expect(readParticipantResponse('event-identity', 'account:account-one')?.companions).toBe(2);
    expect(readParticipantResponse('event-identity', 'account:account-two')).toBeNull();
    expect(readParticipantResponse('event-identity', null)).toBeNull();
  });
});
