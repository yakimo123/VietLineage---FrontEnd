import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialSubscription, subscriptionStatus } from './model';
import { startSubscriptionExpiryClock } from './subscription-clock';

afterEach(() => vi.useRealTimers());

describe('subscription expiry clock', () => {
  it('changes expiry status exactly at the deadline without replacing a query snapshot', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-17T08:00:00.000Z'));
    const state = initialSubscription('nguyen-dinh');
    state.current.planId = 'heritage';
    state.current.expiresAt = '2026-10-17T08:00:05.000Z';
    let timestamp = Date.now();
    const clock = startSubscriptionExpiryClock(state.current.expiresAt, (value) => {
      timestamp = value;
    });
    expect(subscriptionStatus(state, new Date(timestamp))).toBe('active');
    vi.advanceTimersByTime(4999);
    expect(subscriptionStatus(state, new Date(timestamp))).toBe('active');
    vi.advanceTimersByTime(1);
    expect(subscriptionStatus(state, new Date(timestamp))).toBe('expired');
    expect(state.revision).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    clock.dispose();
  });

  it('resynchronizes after a suspended tab resumes and cleans up a changed deadline', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-17T08:00:00.000Z'));
    const onTick = vi.fn();
    const clock = startSubscriptionExpiryClock('2026-10-17T08:00:05.000Z', onTick);
    vi.setSystemTime(new Date('2026-10-17T09:00:00.000Z'));
    clock.refresh();
    expect(onTick).toHaveBeenLastCalledWith(new Date('2026-10-17T09:00:00.000Z').getTime());
    expect(vi.getTimerCount()).toBe(0);
    clock.dispose();
    const previousCalls = onTick.mock.calls.length;
    clock.refresh();
    expect(onTick).toHaveBeenCalledTimes(previousCalls);
  });

  it('never overflows browser timer limits for a yearly term or polls a non-expiring plan', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-17T08:00:00.000Z'));
    const clock = startSubscriptionExpiryClock('2027-10-17T08:00:00.000Z', vi.fn());
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(2_147_483_647);
    expect(vi.getTimerCount()).toBe(1);
    clock.dispose();
    expect(vi.getTimerCount()).toBe(0);
    const free = startSubscriptionExpiryClock(null, vi.fn());
    expect(vi.getTimerCount()).toBe(0);
    free.dispose();
  });
});
