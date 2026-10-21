import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HandHeart } from 'lucide-react';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { donationApi } from '../repository';
import { noticeText } from './donation-text';
import './donation-notices.css';

/** “21/10 · 18:41” from the server clock, without converting time zones. */
function shortStamp(value: string) {
  const match = /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[2]}/${match[1]} · ${match[3]}:${match[4]}` : '';
}

/**
 * The donation inbox is separate from event reminders on the server: updates about the
 * person's own contributions (confirmed, refunded, campaign cancelled…) across their clans.
 */
export function DonationNotices() {
  const { userId } = useApiClan();
  const client = useQueryClient();
  const key = ['api', userId, 'donation-notices'];
  const notices = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => donationApi.notices(0, signal),
    retry: false,
  });
  const read = useMutation({
    mutationFn: (id: number) => donationApi.markRead(id),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const items = notices.data?.content ?? [];
  return (
    <section
      className="card notification-side-card api-donation-notices"
      aria-labelledby="donation-notices"
    >
      <h2 id="donation-notices">Đóng góp của bạn</h2>
      {notices.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải cập nhật đóng góp…" />
      ) : notices.isError ? (
        <WorkspaceProblem
          error={notices.error}
          scope="cập nhật đóng góp"
          compact
          retry={() => void notices.refetch()}
        />
      ) : items.length ? (
        <ul>
          {items.slice(0, 6).map((item) => {
            const unread = item.status !== 'READ';
            return (
              <li key={item.id} className={unread ? 'is-unread' : undefined}>
                <span className="api-donation-notice-icon" aria-hidden="true">
                  <HandHeart size={16} />
                </span>
                <span>
                  <strong>{noticeText(item.kind)}</strong>
                  <small>
                    <time dateTime={item.createdAt}>{shortStamp(item.createdAt)}</time>
                    {unread ? ' · Chưa đọc' : ''}
                  </small>
                </span>
                {unread && (
                  <button
                    type="button"
                    className="api-donation-notice-read"
                    disabled={read.isPending}
                    onClick={() => read.mutate(item.id)}
                  >
                    Đã đọc
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="api-donation-notices-empty">
          Chưa có cập nhật nào. Khi khoản đóng góp của bạn được xác nhận, hoàn tiền hoặc đợt bị hủy,
          thông báo sẽ hiện ở đây.
        </p>
      )}
      {read.isError && <WorkspaceProblem error={read.error} scope="thông báo này" compact />}
      <Link className="button button-secondary full-width" to="/donations">
        <HandHeart size={16} aria-hidden="true" />
        Xem đóng góp dòng họ
      </Link>
    </section>
  );
}
