import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HandHeart } from 'lucide-react';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { donationApi } from '../repository';
import { noticeText } from './donation-text';
import './donation-notices.css';

/** Audit timestamp is UTC; keep the compact day/month display in Vietnam time. */
function shortStamp(value: string) {
  return formatVietnamDateTime(value, 'utc')?.replace(/^(\d{2}\/\d{2})\/\d{4}/, '$1') ?? '';
}

/**
 * The donation inbox is separate from event reminders on the server: updates about the
 * person's own contributions (confirmed, refunded, campaign cancelled…) across their clans.
 */
export function DonationNotices() {
  const { userId } = useApiClan();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const key = ['api', userId, 'donation-notices', page];
  const notices = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => donationApi.notices(page, signal),
    retry: false,
  });
  const read = useMutation({
    mutationFn: (id: number) => donationApi.markRead(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['api', userId, 'donation-notices'] }),
  });
  const items = notices.data?.content ?? [];
  const open = useMutation({
    mutationFn: async (item: (typeof items)[number]) => {
      const epoch = tokenSessionEpoch();
      const params = new URLSearchParams();
      if (item.kind === 'CAMPAIGN_OPENED' && item.clanId && item.campaignId) {
        await donationApi.campaign(item.clanId, item.campaignId);
        params.set('clanId', String(item.clanId));
        params.set('campaignId', String(item.campaignId));
      } else if (item.donationId) {
        const donation = await donationApi.detail(item.donationId);
        if (item.clanId && item.clanId !== donation.clanId)
          throw new Error('Thông báo không khớp dòng họ.');
        params.set('clanId', String(donation.clanId));
        params.set('donationId', String(donation.id));
        if (item.kind === 'CAMPAIGN_CANCELLED' && donation.campaignId) {
          try {
            await donationApi.campaign(donation.clanId, donation.campaignId);
            params.delete('donationId');
            params.set('campaignId', String(donation.campaignId));
          } catch (error) {
            // A donor may retain access to private financial history after losing campaign access.
            if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) throw error;
          }
        }
        if (item.refundRequestId) params.set('refundRequestId', String(item.refundRequestId));
        if (item.issueId) params.set('issueId', String(item.issueId));
      } else {
        throw new Error('Không còn đối tượng để mở.');
      }
      if (tokenSessionEpoch() !== epoch) throw new Error('Phiên đăng nhập đã thay đổi.');
      if (item.status !== 'READ') await donationApi.markRead(item.id);
      return { search: params.toString(), epoch };
    },
    onSuccess: ({ search, epoch }) => {
      if (tokenSessionEpoch() !== epoch) return;
      void client.invalidateQueries({ queryKey: ['api', userId, 'donation-notices'] });
      navigate({ pathname: '/donations', search });
    },
  });
  return (
    <section
      className="card notification-side-card api-donation-notices"
      aria-labelledby="donation-notices"
    >
      <h2 id="donation-notices">Thông báo đóng góp</h2>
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
          {items.map((item) => {
            const unread = item.status !== 'READ';
            return (
              <li key={item.id} className={unread ? 'is-unread' : undefined}>
                <button
                  type="button"
                  className="api-donation-notice-open"
                  disabled={open.isPending || read.isPending}
                  onClick={() => open.mutate(item)}
                >
                  <span className="api-donation-notice-icon" aria-hidden="true">
                    <HandHeart size={16} />
                  </span>
                  <span>
                    <strong>{noticeText(item.kind)}</strong>
                    <small>
                      <time dateTime={item.createdAt}>{shortStamp(item.createdAt)}</time>
                      {unread ? ' · Chưa đọc' : ''}
                    </small>
                    <small>Xem chi tiết</small>
                  </span>
                </button>
                {unread && (
                  <button
                    type="button"
                    className="api-donation-notice-read"
                    disabled={read.isPending || open.isPending}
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
          Thông báo đợt mới và cập nhật khoản đóng góp sẽ hiện ở đây.
        </p>
      )}
      {notices.data && (page > 0 || !notices.data.last) && (
        <div className="api-donation-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            Trang trước
          </button>
          <button
            type="button"
            className="button button-secondary"
            disabled={notices.data.last}
            onClick={() => setPage(page + 1)}
          >
            Trang tiếp
          </button>
        </div>
      )}
      {open.isError && <WorkspaceProblem error={open.error} scope="đối tượng thông báo" compact />}
      {read.isError && <WorkspaceProblem error={read.error} scope="thông báo này" compact />}
      <Link className="button button-secondary full-width" to="/donations">
        <HandHeart size={16} aria-hidden="true" />
        Xem đóng góp dòng họ
      </Link>
    </section>
  );
}
