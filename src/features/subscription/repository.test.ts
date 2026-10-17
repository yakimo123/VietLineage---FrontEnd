import { describe, expect, it } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import { createSubscriptionRepository, subscriptionStorageKey } from './repository';

const admin: AuthUser = {
  id: 'admin',
  fullName: 'Nguyễn Đình An',
  email: 'admin@example.test',
  role: 'clan-admin',
  clanId: 'nguyen-dinh',
};
const scope = { accountId: admin.id, clanId: admin.clanId! };
function setup() {
  let actor: AuthUser | null = { ...admin };
  let fail = false;
  let id = 0;
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (fail) throw new Error('Quota');
      data.set(key, value);
    },
  };
  const repository = createSubscriptionRepository({
    storage: () => storage,
    actor: () => actor,
    now: () => new Date('2026-10-17T08:00:00Z'),
    id: () => String(++id),
  });
  return {
    repository,
    data,
    setActor: (value: AuthUser | null) => {
      actor = value;
    },
    setFail: (value: boolean) => {
      fail = value;
    },
  };
}
describe('local subscription repository boundaries', () => {
  it('scopes data to the clan and refuses a stale or different actor', () => {
    const test = setup();
    test.repository.create(scope, { planId: 'heritage', cycle: 'yearly' });
    expect(test.data.has(subscriptionStorageKey(scope.clanId))).toBe(true);
    test.setActor({ ...admin, id: 'other-account' });
    expect(() => test.repository.read(scope)).toThrow('đã thay đổi');
    test.setActor({ ...admin, clanId: 'different-clan' });
    expect(() => test.repository.resolve(scope, { orderId: 'VL-1', action: 'activate' })).toThrow(
      'đã thay đổi',
    );
  });
  it('lets members view current entitlement but hides other accounts order details and rejects writes', () => {
    const test = setup();
    test.repository.create(scope, { planId: 'heritage', cycle: 'monthly' });
    const member = { ...admin, id: 'member', role: 'member' as const };
    test.setActor(member);
    expect(test.repository.read({ ...scope, accountId: member.id }).orders).toEqual([]);
    expect(() =>
      test.repository.create(
        { ...scope, accountId: member.id },
        { planId: 'legacy', cycle: 'monthly' },
      ),
    ).toThrow('Chỉ Quản trị');
  });
  it('does not treat Platform Administrator or Manager as a clan purchaser', () => {
    for (const role of ['platform-admin', 'manager', 'contributor'] as const) {
      const test = setup();
      test.setActor({ ...admin, role });
      expect(() => test.repository.create(scope, { planId: 'legacy', cycle: 'monthly' })).toThrow(
        'Chỉ Quản trị',
      );
    }
  });
  it('preserves pending state on failed persistence and supports a deliberate retry', () => {
    const test = setup();
    test.repository.create(scope, { planId: 'heritage', cycle: 'monthly' });
    const before = test.data.get(subscriptionStorageKey(scope.clanId));
    test.setFail(true);
    expect(() => test.repository.resolve(scope, { orderId: 'VL-1', action: 'activate' })).toThrow(
      'Không lưu được',
    );
    expect(test.data.get(subscriptionStorageKey(scope.clanId))).toBe(before);
    test.setFail(false);
    expect(
      test.repository.resolve(scope, { orderId: 'VL-1', action: 'activate' }).current.planId,
    ).toBe('heritage');
    expect(() => test.repository.resolve(scope, { orderId: 'VL-1', action: 'activate' })).toThrow(
      'đã được xử lý',
    );
  });
  it('keeps corrupt data intact and does not silently seed over it', () => {
    const test = setup();
    test.data.set(subscriptionStorageKey(scope.clanId), '{corrupt');
    expect(() => test.repository.read(scope)).toThrow('không hợp lệ');
    expect(test.data.get(subscriptionStorageKey(scope.clanId))).toBe('{corrupt');
  });
  it('forbids confirming another clan administrator account order', () => {
    const test = setup();
    test.repository.create(scope, { planId: 'heritage', cycle: 'monthly' });
    test.setActor({ ...admin, id: 'other-admin' });
    expect(() =>
      test.repository.resolve(
        { ...scope, accountId: 'other-admin' },
        { orderId: 'VL-1', action: 'activate' },
      ),
    ).toThrow('tài khoản tạo đơn');
  });
});
