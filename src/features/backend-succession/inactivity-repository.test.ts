import { beforeEach, expect, it, vi } from 'vitest';
import { inactivityRepository } from './inactivity-repository';
import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
vi.mock('@/shared/api/client', () => ({ apiDataRequest: vi.fn(), apiVoidRequest: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(apiDataRequest).mockResolvedValue({ clanId: 3 });
});
it('sends both explicit day counts and the observed version', async () => {
  await inactivityRepository.configure(3, 45, 5, 8, 22);
  expect(apiDataRequest).toHaveBeenCalledWith('/clans/3/inactivity-succession', expect.anything(), {
    method: 'PUT',
    body: JSON.stringify({
      inactiveDays: 45,
      graceDays: 5,
      expectedVersion: 8,
      candidateUserId: 22,
    }),
  });
});
it.each([0, -1, 1.5, Number.NaN, 36501])(
  'rejects invalid day count %s without a request',
  (value) => {
    expect(() => inactivityRepository.configure(3, value, 7, 0, 22)).toThrow();
    expect(() => inactivityRepository.configure(3, 30, value, 0, 22)).toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  },
);
it('does not accept a policy from another clan', async () => {
  vi.mocked(apiDataRequest).mockResolvedValue({ clanId: 4 });
  await expect(inactivityRepository.get(3)).rejects.toThrow('không thuộc');
});
it('withdraws consent with a version and records activity without client timestamps', async () => {
  await inactivityRepository.consent(3, false, 5);
  expect(apiDataRequest).toHaveBeenCalledWith(
    '/clans/3/inactivity-succession/consent',
    expect.anything(),
    {
      method: 'POST',
      body: JSON.stringify({ accept: false, expectedVersion: 5 }),
    },
  );
  await inactivityRepository.activity();
  expect(apiVoidRequest).toHaveBeenCalledWith('/users/me/activity', { method: 'POST' });
});
