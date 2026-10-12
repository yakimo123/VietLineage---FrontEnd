import { ArrowRight, ClipboardCheck, History } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAdministration } from '@/features/administration/repository';
import { useMemberProposals } from '@/features/members/repository';
import { heritageItems } from '@/features/heritage/heritage-data';

/** Mount only for clan administrators; ordinary members do not query internal reviews/logs. */
export function DashboardPendingAttention() {
  const administration = useAdministration();
  const members = useMemberProposals();
  const failed = administration.isError || members.isError;
  const pending = administration.isPending || members.isPending;
  const count = [...(administration.data?.proposals ?? []), ...(members.data ?? [])].filter(
    (proposal) => proposal.status === 'pending',
  ).length;
  return (
    <div>
      <span className="dashboard-attention-icon">
        <ClipboardCheck size={20} aria-hidden="true" />
      </span>
      <div>
        <h3>Đề xuất chờ phê duyệt</h3>
        <p role={failed ? 'status' : undefined}>
          {failed
            ? 'Chưa tải được số đề xuất. Mở danh sách để thử lại.'
            : pending
              ? 'Đang tải các đề xuất…'
              : `${count} đề xuất đang chờ kiểm tra. Không thể tự duyệt đề xuất của mình.`}
        </p>
        <Link to="/administration/approvals" className="text-link">
          Xem đề xuất <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

export function DashboardRecentActivity() {
  const query = useAdministration();
  const recent = [...(query.data?.activity ?? [])]
    .filter((entry) => Number.isFinite(Date.parse(entry.createdAt)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 4);
  return (
    <section className="card dashboard-panel">
      <div className="dashboard-section-heading">
        <h2>Hoạt động gần đây</h2>
        <Link to="/administration/activity" className="text-link">
          Xem tất cả <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
      <p className="muted small">Nhật ký dữ liệu hư cấu trên trình duyệt, chưa đồng bộ máy chủ.</p>
      {query.isError ? (
        <p role="status">Không tải được nhật ký. Mở lịch sử hoạt động để thử lại.</p>
      ) : query.isPending ? (
        <p role="status">Đang tải hoạt động…</p>
      ) : !recent.length ? (
        <p className="muted">Chưa có hoạt động được ghi nhận.</p>
      ) : (
        <ol className="dashboard-recent-activity">
          {recent.map((entry) => (
            <li key={entry.id}>
              <History size={16} aria-hidden="true" />
              <div>
                <p>
                  <strong>{entry.actor}</strong> · {entry.title}
                </p>
                <p className="muted small">{entry.target}</p>
                <time dateTime={entry.createdAt}>
                  {new Date(entry.createdAt).toLocaleString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="dashboard-memory-preview">
        <span>Tư liệu nghi lễ minh họa — không phải ảnh của các hoạt động trên</span>
        <div>
          {heritageItems.map((item) => (
            <Link key={item.id} to="/heritage" aria-label={`Xem tư liệu minh họa: ${item.title}`}>
              <img src={item.image} alt={item.alt} width="72" height="64" loading="lazy" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
