import { AlertCircle, CircleCheck } from 'lucide-react';
import { moneyLabel } from '@/features/backend-donations/model';
import type { Report } from './model';
import { evaluateBudgetCoverage } from './budget-status';

/**
 * Thẻ đối chiếu dự trù thu – chi so với tổng dự toán đã duyệt:
 * đủ hoặc dư dự toán hiện màu xanh, còn thiếu hiện màu đỏ.
 */
export function BudgetCoverageBanner({
  report,
}: {
  report: Pick<Report, 'budgetTotal' | 'totalReceived' | 'totalRefunded' | 'bank' | 'cash'>;
}) {
  const coverage = evaluateBudgetCoverage(report);
  const statusLabel = coverage.sufficient
    ? coverage.difference > 0
      ? `Đủ dự toán · Dư ${moneyLabel(coverage.difference)}`
      : 'Đủ dự toán'
    : `Thiếu ${moneyLabel(-coverage.difference)}`;
  const summaryNote = coverage.sufficient
    ? coverage.difference > 0
      ? 'Khoản thực thu đã vượt tổng dự toán đã duyệt.'
      : 'Khoản thực thu đã đáp ứng đủ tổng dự toán đã duyệt.'
    : 'Khoản thực thu hiện chưa đủ so với tổng dự toán đã duyệt.';

  return (
    <div
      className={`finance-budget-status is-${coverage.tone}`}
      data-budget-status={coverage.tone}
      role="status"
    >
      <div className="finance-budget-status-head">
        <div className="finance-budget-status-title">
          <span className="finance-budget-status-icon" aria-hidden="true">
            {coverage.sufficient ? <CircleCheck size={18} /> : <AlertCircle size={18} />}
          </span>
          <div>
            <strong>Dự trù thu – chi</strong>
            <span>{summaryNote}</span>
          </div>
        </div>
        <span className={`finance-budget-pill is-${coverage.tone}`}>{statusLabel}</span>
      </div>
      <div className="finance-budget-meter-row">
        <div
          className="finance-budget-meter"
          role="meter"
          aria-label="Mức đáp ứng dự toán thu chi"
          aria-valuemin={0}
          aria-valuemax={Math.max(1, coverage.budgetTotal)}
          aria-valuenow={Math.min(
            Math.max(0, coverage.netCollected),
            Math.max(1, coverage.budgetTotal),
          )}
          aria-valuetext={`${coverage.rawPercent}% — ${statusLabel}`}
        >
          <i style={{ width: `${coverage.percent}%` }} />
        </div>
        <span className="finance-budget-figure">
          Thực thu <strong>{moneyLabel(Math.max(0, coverage.netCollected))}</strong> / Dự toán{' '}
          <strong>{moneyLabel(coverage.budgetTotal)}</strong> ({coverage.rawPercent}%)
        </span>
      </div>
    </div>
  );
}
