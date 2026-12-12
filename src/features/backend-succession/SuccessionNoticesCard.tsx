import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { noticeReferenceTexts, type SuccessionNotice } from './model';
import { successionRepository } from './repository';
import { successionKeys, useSuccessionNotices } from './queries';
import '@/features/backend-donations/pages/donation-notices.css';

function shortStamp(value: string) {
  return formatVietnamDateTime(value, 'utc')?.replace(/^(\d{2}\/\d{2})\/\d{4}/, '$1') ?? '';
}

export function successionNoticeSearch(clanId: number, item: SuccessionNotice): string {
  const params = new URLSearchParams({ clanId: String(clanId) });
  if (item.referenceType === 'REQUEST') {
    params.set('tab', 'requests');
    params.set('requestId', String(item.referenceId));
  } else if (item.referenceType === 'PLAN') {
    params.set('tab', 'designation');
  } else if (item.referenceType === 'BRANCH') {
    params.set('tab', 'branches');
  }
  return params.toString();
}

export function SuccessionNoticesCard() {
  const { isOwner } = useApiClan();
  return isOwner === true ? <OwnerSuccessionNoticesCard /> : null;
}

function OwnerSuccessionNoticesCard() {
  const { clanId, clan, userId } = useApiClan();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const notices = useSuccessionNotices(clanId, page, 10);

  const read = useMutation({
    mutationFn: (noticeId: number) => successionRepository.markNoticeRead(clanId!, noticeId),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId ?? 0) }),
  });

  const open = useMutation({
    mutationFn: async (item: SuccessionNotice) => {
      const epoch = tokenSessionEpoch();
      if (item.status !== 'READ') {
        await successionRepository.markNoticeRead(item.clanId, item.id);
      }
      if (tokenSessionEpoch() !== epoch) throw new Error('Phiên đăng nhập đã thay đổi.');
      return { search: successionNoticeSearch(item.clanId, item), epoch };
    },
    onSuccess: ({ search, epoch }) => {
      if (tokenSessionEpoch() !== epoch) return;
      void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId ?? 0) });
      navigate({ pathname: '/succession', search });
    },
  });

  if (clanId === null) return null;
  if (notices.error instanceof ApiError && notices.error.status === 404) {
    return null;
  }

  const items = notices.data?.content ?? [];

  return (
    <section
      className="card notification-side-card api-donation-notices"
      aria-labelledby="succession-notices-heading"
    >
      <h2 id="succession-notices-heading">Thông báo kế nhiệm{clan ? ` · ${clan.name}` : ''}</h2>
      {notices.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải thông báo kế nhiệm…" />
      ) : notices.isError ? (
        <WorkspaceProblem
          error={notices.error}
          scope="thông báo kế nhiệm"
          compact
          retry={() => void notices.refetch()}
        />
      ) : items.length > 0 ? (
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
                    <ShieldCheck size={16} />
                  </span>
                  <span>
                    <strong>{item.title}</strong>
                    <small>
                      {noticeReferenceTexts[item.referenceType] ?? 'Kế nhiệm'} #{item.referenceId} ·{' '}
                      <time dateTime={item.createdAt}>{shortStamp(item.createdAt)}</time>
                      {unread ? ' · Chưa đọc' : ''}
                    </small>
                    <small>Mở chi tiết kế nhiệm</small>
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
          Chưa có thông báo kế nhiệm hoặc chuyển giao quyền trong dòng họ đang chọn.
        </p>
      )}
      {notices.data && (page > 0 || !notices.data.last) && (
        <div className="api-donation-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Trang trước
          </button>
          <button
            type="button"
            className="button button-secondary"
            disabled={notices.data.last}
            onClick={() => setPage((p) => p + 1)}
          >
            Trang tiếp
          </button>
        </div>
      )}
      {open.isError && <WorkspaceProblem error={open.error} scope="thông báo kế nhiệm" compact />}
      {read.isError && <WorkspaceProblem error={read.error} scope="đánh dấu đã đọc" compact />}
      <Link className="button button-secondary full-width" to="/succession">
        <ShieldCheck size={16} aria-hidden="true" />
        Mở kế nhiệm dòng họ
      </Link>
    </section>
  );
}
