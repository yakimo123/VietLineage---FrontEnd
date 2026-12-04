import type { Report } from './model';

export type BudgetTone = 'sufficient' | 'shortfall';

export type BudgetCoverage = {
  /** Thực thu ròng của sự kiện (đã thu − đã hoàn + nhận từ đợt khác − chuyển đi). */
  netCollected: number;
  /** Tổng dự toán đã duyệt. */
  budgetTotal: number;
  /** Chênh lệch = thực thu ròng − tổng dự toán (>= 0: đủ/dư, < 0: còn thiếu). */
  difference: number;
  /** True khi đủ hoặc dư dự toán (xanh), false khi còn thiếu (đỏ). */
  sufficient: boolean;
  /** Tỷ lệ đạt dự toán trong khoảng 0..100 để vẽ thanh tiến độ. */
  percent: number;
  /** Tỷ lệ phần trăm thực tế (có thể vượt 100% khi thu dư). */
  rawPercent: number;
  tone: BudgetTone;
};

/**
 * Màu của một số tiền còn lại hoặc có thể chi: còn tiền thì xanh, âm thì đỏ; 0 đ không phải đủ
 * cũng không phải thiếu nên để màu thường.
 */
export function budgetTone(amount: number): BudgetTone | null {
  if (amount === 0) return null;
  return amount < 0 ? 'shortfall' : 'sufficient';
}

/** So sánh khoản thực thu ròng của sự kiện với tổng dự toán đã duyệt. */
export function evaluateBudgetCoverage(
  report: Pick<Report, 'budgetTotal' | 'totalReceived' | 'totalRefunded' | 'bank' | 'cash'>,
): BudgetCoverage {
  const netCollected =
    report.totalReceived -
    report.totalRefunded +
    report.bank.allocationIn +
    report.cash.allocationIn -
    report.bank.allocationOut -
    report.cash.allocationOut;
  const budgetTotal = report.budgetTotal;
  const difference = netCollected - budgetTotal;
  const sufficient = difference >= 0;
  const rawPercent =
    budgetTotal > 0 ? Math.round((Math.max(0, netCollected) / budgetTotal) * 100) : 100;
  const percent = Math.min(100, Math.max(0, rawPercent));
  return {
    netCollected,
    budgetTotal,
    difference,
    sufficient,
    percent,
    rawPercent,
    tone: sufficient ? 'sufficient' : 'shortfall',
  };
}
