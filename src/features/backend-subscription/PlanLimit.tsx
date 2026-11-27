import { Link } from 'react-router-dom';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { planLimit } from './model';
import { useSubscriptionUsage } from './queries';
import './plan-limit.css';

/**
 * The plan's quota beside the button that adds a tree or a profile. The server answers usage
 * only to the clan owner; while it loads, on an error or without that right nothing is shown,
 * so no number is ever guessed.
 */
export function PlanLimit({ kind }: { kind: 'trees' | 'members' }) {
  const { clanId, userId, isOwner } = useActiveClan();
  const usage = useSubscriptionUsage(userId, clanId, isOwner === true);
  if (isOwner !== true || !usage.data || usage.isError) return null;
  const { text, full } = planLimit(usage.data, kind);
  return (
    <Link
      to="/subscription"
      className={`plan-limit${full ? ' is-full' : ''}`}
      title={
        full
          ? 'Đã dùng hết hạn mức của gói: xem gói dịch vụ'
          : kind === 'members'
            ? 'Tổng hồ sơ tính vào hạn mức gói (bao gồm cả hồ sơ đã lưu trữ) — bấm để xem gói dịch vụ'
            : 'Tổng số cây gia phả tính vào hạn mức gói — bấm để xem gói dịch vụ'
      }
    >
      <span className="sr-only">Hạn mức gói: </span>
      {text}
      {full && ' · đã đủ'}
    </Link>
  );
}
