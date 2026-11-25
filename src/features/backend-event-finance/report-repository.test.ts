import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
vi.mock('@/shared/api/token-session', () => ({ tokenSessionEpoch: () => 5 }));
vi.mock('@/shared/api/signed-transfer', () => ({
  downloadSignedFile: vi.fn(),
  uploadSignedFile: vi.fn(),
}));
import { ApiError } from '@/shared/api/client';
import { eventFinanceRepository as repository } from './repository';

const ack = { resourceType: 'PLAN', resourceId: 501, resultVersion: 9, state: 'CLOSED' };
const page = (content: unknown[], last = true, pageNumber = 0) => ({
  content,
  pageNumber,
  pageSize: 100,
  totalElements: content.length,
  totalPages: 1,
  last,
});
const campaign = (id: number, eventId: number | null, overrides: Record<string, unknown> = {}) => ({
  id,
  clanId: 3,
  version: 2,
  status: 'OPEN',
  name: `Đợt ${id}`,
  currency: 'VND',
  eventId,
  ...overrides,
});
type Sent = { method?: string; body?: string; headers?: Record<string, string> };
const sent = (index: number) => {
  const [path, , options = {}] = apiDataRequest.mock.calls[index] as [string, unknown, Sent];
  return { path, ...options, key: options.headers?.['Idempotency-Key'] };
};
const paths = () => apiDataRequest.mock.calls.map((call) => call[0] as string);
let event = 700;

beforeEach(() => {
  apiDataRequest.mockReset().mockResolvedValue(ack);
  event += 1;
});

describe('report and books', () => {
  it('reads the whole report of this event and refuses one of another event', async () => {
    apiDataRequest.mockResolvedValueOnce({ eventId: 88, planId: 501 });
    await expect(repository.report(3, 88)).resolves.toMatchObject({ eventId: 88 });
    apiDataRequest.mockResolvedValueOnce({ eventId: 89, planId: 501 });
    await expect(repository.report(3, 88)).rejects.toThrow('Phản hồi không thuộc sự kiện');
    expect(paths()[0]).toBe('/clans/3/events/88/finance/report');
  });
  it('reads the three owner books 20 rows a page', async () => {
    apiDataRequest.mockResolvedValue(page([]));
    await repository.contributions(3, 88, 0);
    await repository.entries(3, 88, 1);
    await repository.history(3, 88, 2);
    expect(paths()).toEqual([
      '/clans/3/events/88/finance/contributions?page=0&size=20',
      '/clans/3/events/88/finance/entries?page=1&size=20',
      '/clans/3/events/88/finance/history?page=2&size=20',
    ]);
  });
});

describe('closing and settling', () => {
  it('sends CLOSE and SETTLE with the plan version and a reason, each with a key of its own', async () => {
    await repository.planAction(3, event, 7, 'CLOSE', 'Kết thúc nhận đóng góp cho sự kiện');
    await repository.planAction(3, event, 8, 'SETTLE', 'Quyết toán tài chính sự kiện');
    expect([sent(0).path, sent(0).method, JSON.parse(sent(0).body!)]).toEqual([
      `/clans/3/events/${event}/finance/plan/actions`,
      'POST',
      { expectedVersion: 7, action: 'CLOSE', reason: 'Kết thúc nhận đóng góp cho sự kiện' },
    ]);
    expect(JSON.parse(sent(1).body!)).toEqual({
      expectedVersion: 8,
      action: 'SETTLE',
      reason: 'Quyết toán tài chính sự kiện',
    });
    expect(sent(0).key).toMatch(/^[A-Za-z0-9._:-]{1,128}$/);
    expect(sent(1).key).not.toBe(sent(0).key);
  });
  it('resends a settlement whose answer was lost with the same key and body, once', async () => {
    apiDataRequest.mockRejectedValueOnce(new ApiError('offline', 0));
    await expect(repository.planAction(3, event, 8, 'SETTLE', 'Quyết toán')).rejects.toThrow();
    // Two presses while the second send runs join it.
    const first = repository.planAction(3, event, 8, 'SETTLE', 'Quyết toán');
    const second = repository.planAction(3, event, 8, 'SETTLE', 'Quyết toán');
    await Promise.all([first, second]);
    expect(apiDataRequest).toHaveBeenCalledTimes(2);
    expect(sent(1).key).toBe(sent(0).key);
    expect(sent(1).body).toBe(sent(0).body);
  });
  it('finds the open bank campaigns of this event only, reading every page', async () => {
    apiDataRequest
      .mockResolvedValueOnce(page([campaign(9, 88), campaign(10, 77)], false, 0))
      .mockResolvedValueOnce(page([campaign(11, null), campaign(12, 88)], true, 1));
    await expect(repository.openCampaigns(3, 88)).resolves.toEqual({
      campaigns: [campaign(9, 88), campaign(12, 88)],
      complete: true,
    });
    expect(paths()).toEqual([
      '/clans/3/donation-campaigns?status=OPEN&page=0&size=100',
      '/clans/3/donation-campaigns?status=OPEN&page=1&size=100',
    ]);
  });
  it('refuses campaigns of another clan, or ones that are not open', async () => {
    apiDataRequest.mockResolvedValueOnce(page([campaign(9, 88, { clanId: 4 })]));
    await expect(repository.openCampaigns(3, 88)).rejects.toThrow('Phản hồi không thuộc');
    apiDataRequest.mockResolvedValueOnce(page([campaign(9, 88, { status: 'CLOSED' })]));
    await expect(repository.openCampaigns(3, 88)).rejects.toThrow('Phản hồi không thuộc');
  });
  it('counts what still blocks settlement: waiting pledges and unfinished expenses', async () => {
    const pledge = (resourceType: string, id: number, state: string) => ({
      resourceType,
      id,
      state,
    });
    const spend = (id: number, state: string) => ({ id, state });
    apiDataRequest.mockImplementation((path: string) =>
      Promise.resolve(
        path.includes('/contributions?page=0')
          ? page(
              [
                pledge('CASH_CONTRIBUTION', 801, 'PENDING'),
                pledge('CASH_CONTRIBUTION', 802, 'CONFIRMED'),
                pledge('BANK_DONATION', 801, 'PENDING'),
              ],
              false,
            )
          : path.includes('/contributions?page=1')
            ? page([
                pledge('CASH_CONTRIBUTION', 803, 'PENDING'),
                pledge('BANK_DONATION', 9, 'SUCCESS'),
              ])
            : page(
                ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'PAID'].map(
                  (state, index) => spend(701 + index, state),
                ),
              ),
      ),
    );
    await expect(repository.openWork(3, 88)).resolves.toEqual({
      pendingCash: 2,
      pendingBank: 1,
      openExpenses: 3,
      complete: true,
    });
    expect(paths().sort()).toEqual([
      '/clans/3/events/88/finance/contributions?page=0&size=100',
      '/clans/3/events/88/finance/contributions?page=1&size=100',
      '/clans/3/events/88/finance/expenses?page=0&size=100',
    ]);
  });
});
