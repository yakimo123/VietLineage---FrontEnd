import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', () => ({ apiDataRequest }));
import { recurrenceRepository as repository, type RecurrenceSeries } from './recurrence-repository';

const series: RecurrenceSeries = {
  id: 10,
  clanId: 2,
  version: 4,
  name: 'Họp dòng họ',
  pattern: 'MONTHLY',
  interval: 1,
  startDate: '2027-01-31',
  startTime: '08:00:00',
  endCondition: 'AFTER_COUNT',
  maxOccurrences: 4,
  status: 'ACTIVE',
  generatedCount: 2,
};
const input = {
  event: {
    name: 'Họp dòng họ',
    description: null,
    type: 'CLAN_MEETING' as const,
    startTime: '2027-01-31T08:00:00',
    endTime: null,
    relatedMemberId: null,
    locationId: null,
  },
  pattern: 'MONTHLY' as const,
  interval: 1,
  endCondition: 'AFTER_COUNT' as const,
  maxOccurrences: 4,
  through: '2027-04-30',
};

describe('recurrence API boundaries', () => {
  beforeEach(() => apiDataRequest.mockReset());
  it('previews the exact schedule through the real clan API', async () => {
    apiDataRequest.mockResolvedValueOnce({ slots: [], hasMore: false });
    await repository.preview(2, input);
    expect(apiDataRequest).toHaveBeenCalledWith(
      '/clans/2/event-recurrences/preview',
      expect.anything(),
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  });
  it('sends the expected series version when generating or stopping', async () => {
    apiDataRequest.mockResolvedValueOnce({ series, eventIds: [5], hasMore: false });
    await repository.generate(2, series, '2027-04-30');
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/event-recurrences/10/generate');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedVersion: 4,
      through: '2027-04-30',
    });
    apiDataRequest.mockResolvedValueOnce({ ...series, status: 'STOPPED' });
    await repository.stop(2, series);
    expect(apiDataRequest.mock.calls[1][0]).toBe('/clans/2/event-recurrences/10/stop');
    expect(JSON.parse(apiDataRequest.mock.calls[1][2].body)).toEqual({ expectedVersion: 4 });
  });
  it('edits future drafts using series version, never a client-defined list of events', async () => {
    apiDataRequest.mockResolvedValueOnce({ series, updatedDrafts: 2, preservedOccurrences: 1 });
    await repository.editFuture(2, series, {
      name: 'Tên mới',
      description: null,
      time: '09:00:00',
      durationMinutes: 60,
    });
    expect(apiDataRequest.mock.calls[0][0]).toBe('/clans/2/event-recurrences/10/edit-future');
    expect(JSON.parse(apiDataRequest.mock.calls[0][2].body)).toEqual({
      expectedVersion: 4,
      name: 'Tên mới',
      description: null,
      time: '09:00:00',
      durationMinutes: 60,
    });
  });
  it('rejects wrong clan and does not silently retry writes', async () => {
    await expect(repository.stop(3, series)).rejects.toThrow('sai phạm vi');
    expect(apiDataRequest).not.toHaveBeenCalled();
    const conflict = new Error('409');
    apiDataRequest.mockRejectedValueOnce(conflict);
    await expect(repository.generate(2, series, '2027-04-30')).rejects.toBe(conflict);
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
});
