import { describe, expect, it } from 'vitest';
import { budgetTone, evaluateBudgetCoverage } from './budget-status';

const zeroSource = {
  received: 0,
  refunded: 0,
  refundReserved: 0,
  spent: 0,
  returned: 0,
  expenseReserved: 0,
  allocationIn: 0,
  allocationOut: 0,
  balance: 0,
  available: 0,
};

describe('budgetTone', () => {
  it('is green for money left, red below zero, and plain when there is none', () => {
    expect(budgetTone(0)).toBeNull();
    expect(budgetTone(100_000)).toBe('sufficient');
    expect(budgetTone(-1)).toBe('shortfall');
    expect(budgetTone(-250_000)).toBe('shortfall');
  });
});

describe('evaluateBudgetCoverage', () => {
  it('marks shortfall (red) when collected funding is below the approved budget', () => {
    const result = evaluateBudgetCoverage({
      budgetTotal: 1_500_000,
      totalReceived: 1_200_000,
      totalRefunded: 0,
      bank: { ...zeroSource, received: 700_000 },
      cash: { ...zeroSource, received: 500_000 },
    });
    expect(result).toEqual({
      netCollected: 1_200_000,
      budgetTotal: 1_500_000,
      difference: -300_000,
      sufficient: false,
      percent: 80,
      rawPercent: 80,
      tone: 'shortfall',
    });
  });

  it('marks sufficient (green) when collected funding meets or exceeds the approved budget', () => {
    const exact = evaluateBudgetCoverage({
      budgetTotal: 1_250_000,
      totalReceived: 1_250_000,
      totalRefunded: 0,
      bank: { ...zeroSource, received: 1_250_000 },
      cash: zeroSource,
    });
    expect(exact.sufficient).toBe(true);
    expect(exact.tone).toBe('sufficient');
    expect(exact.difference).toBe(0);
    expect(exact.percent).toBe(100);

    const surplus = evaluateBudgetCoverage({
      budgetTotal: 1_000_000,
      totalReceived: 1_450_000,
      totalRefunded: 150_000,
      bank: { ...zeroSource, received: 1_450_000, refunded: 150_000 },
      cash: zeroSource,
    });
    expect(surplus).toEqual({
      netCollected: 1_300_000,
      budgetTotal: 1_000_000,
      difference: 300_000,
      sufficient: true,
      percent: 100,
      rawPercent: 130,
      tone: 'sufficient',
    });
  });

  it('accounts for allocations between campaigns when calculating net collected', () => {
    const moved = evaluateBudgetCoverage({
      budgetTotal: 1_000_000,
      totalReceived: 800_000,
      totalRefunded: 0,
      bank: { ...zeroSource, received: 800_000, allocationIn: 300_000, allocationOut: 50_000 },
      cash: zeroSource,
    });
    expect(moved.netCollected).toBe(1_050_000);
    expect(moved.difference).toBe(50_000);
    expect(moved.sufficient).toBe(true);
    expect(moved.tone).toBe('sufficient');
  });
});
