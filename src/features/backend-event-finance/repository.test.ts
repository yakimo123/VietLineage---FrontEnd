import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
const tokenSessionEpoch = vi.hoisted(() => vi.fn(() => 5));
vi.mock('@/shared/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
vi.mock('@/shared/api/token-session', () => ({ tokenSessionEpoch }));
import { ApiError } from '@/shared/api/client';
import { eventFinanceRepository as repository, sendCommand } from './repository';

const input = {
  name: 'Kế hoạch giỗ',
  purpose: 'Tổ chức giỗ dòng họ',
  environment: 'LIVE' as const,
  items: [{ name: 'Mâm cỗ', quantity: 2, unitCost: 500000 }],
};
const ack = { resourceType: 'PLAN', resourceId: 501, resultVersion: 1, state: 'DRAFT' };
const plan = {
  id: 501,
  clanId: 3,
  eventId: 88,
  version: 2,
  name: 'Kế hoạch giỗ',
  purpose: 'Tổ chức giỗ dòng họ',
  environment: 'LIVE',
  state: 'APPROVED',
  budgetRevision: 1,
  budgetTotal: 1000000,
  createdById: 9,
  items: [],
};
type Sent = { method: string; body: string; headers: Record<string, string> };
const sent = (index: number) => {
  const [path, , options] = apiDataRequest.mock.calls[index] as [string, unknown, Sent];
  return { path, ...options, key: options.headers['Idempotency-Key'] };
};
let ambiguous = 0;
/** Each test uses its own event, so no remembered key leaks from one test into another. */
const nextEvent = () => 100 + ++ambiguous;

beforeEach(() => {
  apiDataRequest.mockReset().mockResolvedValue(ack);
  tokenSessionEpoch.mockReset().mockReturnValue(5);
});

describe('event finance reads', () => {
  it('reads the plan of the event and keeps its items in saved order', async () => {
    apiDataRequest.mockResolvedValue({
      ...plan,
      items: [
        {
          id: 2,
          version: 0,
          position: 1,
          name: 'B',
          quantity: 1,
          unitCost: 1,
          plannedAmount: 1,
          workState: 'TODO',
        },
        {
          id: 1,
          version: 0,
          position: 0,
          name: 'A',
          quantity: 1,
          unitCost: 1,
          plannedAmount: 1,
          workState: 'DONE',
        },
      ],
    });
    const result = await repository.plan(3, 88);
    expect(apiDataRequest.mock.calls[0]![0]).toBe('/clans/3/events/88/finance/plan');
    expect(result?.items.map((item) => item.name)).toEqual(['A', 'B']);
  });
  it('turns “no plan” (404, also a draft hidden from members) into null, nothing else', async () => {
    apiDataRequest.mockRejectedValueOnce(new ApiError('missing', 404, 'RESOURCE_NOT_FOUND'));
    await expect(repository.plan(3, 88)).resolves.toBeNull();
    apiDataRequest.mockRejectedValueOnce(new ApiError('denied', 403, 'ACCESS_DENIED'));
    await expect(repository.plan(3, 88)).rejects.toMatchObject({ status: 403 });
  });
  it('refuses a plan of another clan or event', async () => {
    apiDataRequest.mockResolvedValue({ ...plan, eventId: 89 });
    await expect(repository.plan(3, 88)).rejects.toThrow('Phản hồi không thuộc sự kiện đang xem.');
  });
  it('checks ids before building a path', async () => {
    await expect(repository.plan(0, 88)).rejects.toThrow();
    expect(() => repository.progress(3, 88, 1.5, 0, 'DONE')).toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
});

describe('event finance commands', () => {
  it('creates with POST, the exact body and an Idempotency-Key, without a version', async () => {
    await repository.createPlan(3, nextEvent(), input);
    const call = sent(0);
    expect(call.path).toBe(`/clans/3/events/${100 + ambiguous}/finance/plan`);
    expect(call.method).toBe('POST');
    expect(JSON.parse(call.body)).toEqual(input);
    expect(call.key).toMatch(/^[A-Za-z0-9._:-]{1,128}$/);
  });
  it('sends the version each command is checked against', async () => {
    const event = nextEvent();
    await repository.updatePlan(3, event, 4, input);
    await repository.planAction(3, event, 5, 'APPROVE', 'Thống nhất dự toán');
    await repository.progress(3, event, 601, 7, 'IN_PROGRESS');
    expect([sent(0).method, JSON.parse(sent(0).body)]).toEqual([
      'PUT',
      { expectedVersion: 4, ...input },
    ]);
    expect([sent(1).path.endsWith('/finance/plan/actions'), JSON.parse(sent(1).body)]).toEqual([
      true,
      { expectedVersion: 5, action: 'APPROVE', reason: 'Thống nhất dự toán' },
    ]);
    // Progress carries the item's own version, not the plan's.
    expect([sent(2).method, sent(2).path, JSON.parse(sent(2).body)]).toEqual([
      'PATCH',
      `/clans/3/events/${event}/finance/plan/items/601/progress`,
      { expectedVersion: 7, workState: 'IN_PROGRESS' },
    ]);
    expect(new Set([0, 1, 2].map((index) => sent(index).key)).size).toBe(3);
  });
  it('gives every new action a new key', async () => {
    const event = nextEvent();
    await repository.planAction(3, event, 1, 'APPROVE', 'Lần một');
    await repository.planAction(3, event, 2, 'OPEN', 'Lần hai');
    // The same choice again after it went through is a new action too.
    await repository.planAction(3, event, 2, 'OPEN', 'Lần hai');
    expect(new Set([0, 1, 2].map((index) => sent(index).key)).size).toBe(3);
  });
  it.each([
    ['a lost connection', new ApiError('offline', 0)],
    ['a server failure', new ApiError('down', 503)],
    ['an unreadable success', new ApiError('broken body', 200)],
    ['a cancelled request', new DOMException('aborted', 'AbortError')],
  ])('resends the same key and body after %s', async (_, failure) => {
    const event = nextEvent();
    apiDataRequest.mockRejectedValueOnce(failure);
    await expect(repository.planAction(3, event, 1, 'APPROVE', 'Thống nhất')).rejects.toBe(failure);
    await repository.planAction(3, event, 1, 'APPROVE', 'Thống nhất');
    expect(sent(1).key).toBe(sent(0).key);
    expect(sent(1).body).toBe(sent(0).body);
    // Once answered, the next press starts over.
    await repository.planAction(3, event, 1, 'APPROVE', 'Thống nhất');
    expect(sent(2).key).not.toBe(sent(0).key);
  });
  it.each([
    ['a version conflict', new ApiError('changed', 409, 'EVENT_FINANCE_VERSION_CONFLICT')],
    ['a refused request', new ApiError('invalid', 400, 'INVALID_EVENT_FINANCE_REQUEST')],
    ['a denial', new ApiError('denied', 403, 'ACCESS_DENIED')],
  ])('starts a new key after %s, which the server answered for sure', async (_, refusal) => {
    const event = nextEvent();
    apiDataRequest.mockRejectedValueOnce(refusal);
    await expect(repository.progress(3, event, 601, 0, 'DONE')).rejects.toBe(refusal);
    await repository.progress(3, event, 601, 0, 'DONE');
    expect(sent(1).key).not.toBe(sent(0).key);
  });
  it('treats a changed body after a lost answer as a new choice with a new key', async () => {
    const event = nextEvent();
    apiDataRequest.mockRejectedValueOnce(new ApiError('offline', 0));
    await expect(repository.updatePlan(3, event, 2, input)).rejects.toThrow();
    await repository.updatePlan(3, event, 3, input);
    expect(sent(1).key).not.toBe(sent(0).key);
  });
  it('joins a second press while the first is still running', async () => {
    const event = nextEvent();
    let finish!: (value: unknown) => void;
    apiDataRequest.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const first = repository.planAction(3, event, 1, 'APPROVE', 'Thống nhất');
    const second = repository.planAction(3, event, 1, 'APPROVE', 'Thống nhất');
    await Promise.resolve();
    finish(ack);
    await expect(Promise.all([first, second])).resolves.toEqual([ack, ack]);
    expect(apiDataRequest).toHaveBeenCalledTimes(1);
  });
  it('never reuses a key across a sign-out and sign-in', async () => {
    const event = nextEvent();
    apiDataRequest.mockRejectedValueOnce(new ApiError('offline', 0));
    await expect(repository.planAction(3, event, 1, 'OPEN', 'Mở thu')).rejects.toThrow();
    tokenSessionEpoch.mockReturnValue(6);
    await repository.planAction(3, event, 1, 'OPEN', 'Mở thu');
    expect(sent(1).key).not.toBe(sent(0).key);
  });
  it('keeps separate keys for separate commands', async () => {
    const send = vi.fn(async (key: string) => key);
    const one = await sendCommand('slot-a', { a: 1 }, send);
    const two = await sendCommand('slot-b', { a: 1 }, send);
    expect(one).not.toBe(two);
  });
});
