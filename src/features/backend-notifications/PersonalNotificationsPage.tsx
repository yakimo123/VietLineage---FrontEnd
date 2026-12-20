import { useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, HandHeart, Users, Settings, Search } from 'lucide-react';
import { useListMotion } from '@/shared/lib/list-motion';
import {
  readNotificationBatch,
  NotificationReadBatchError,
} from '@/features/backend-events/read-batch';
import { Badge } from '@/shared/ui';
import { useApiClan, useClanDirectory } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { donationApi } from '@/features/backend-donations/repository';
import { noticeText } from '@/features/backend-donations/pages/donation-text';
import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { formatVietnamDateTime } from '@/shared/lib/vietnam-time';
import { personalInboxRepository as repository, type PersonalNotice } from './repository';
import { NotificationPreferences } from './NotificationPreferences';
import { SuccessionNoticeDialog } from './SuccessionNoticeDialog';
import '@/features/notifications/notifications.css';
import './personal-notifications.css';

const categories = {
  ALL: 'Tất cả loại',
  EVENT: 'Sự kiện',
  DONATION: 'Đóng góp',
  SUCCESSION: 'Kế nhiệm',
};
// Collapse duplicate succession updates within the current server page only.
export function groupNotices(items: PersonalNotice[]) {
  const groups = new Map<string, PersonalNotice[]>();
  for (const item of items) {
    const key =
      item.category === 'SUCCESSION'
        ? [item.category, item.clanId, item.referenceType, item.referenceId].join(':')
        : [item.category, item.id].join(':');
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}
export function inboxQuery(params: URLSearchParams) {
  const query = new URLSearchParams({
    page: '0',
    size: '20',
    category: 'ALL',
    status: 'ALL',
    sort: 'newest',
  });
  const page = Number(params.get('page') ?? 0);
  if (Number.isSafeInteger(page) && page >= 0 && page <= Math.floor(2147483647 / 20))
    query.set('page', String(page));
  const category = params.get('category');
  if (category && Object.hasOwn(categories, category)) query.set('category', category);
  const status = params.get('status');
  if (status === 'READ' || status === 'UNREAD') query.set('status', status);
  const clan = Number(params.get('clanId'));
  if (Number.isSafeInteger(clan) && clan > 0) query.set('clanId', String(clan));
  if (params.get('q')?.trim()) query.set('q', params.get('q')!.trim().slice(0, 120));
  if (params.get('sort') === 'oldest') query.set('sort', 'oldest');
  return query;
}
export function PersonalNotificationsPage() {
  const { userId } = useApiClan();
  return <Inbox key={userId} />;
}
function Inbox() {
  const { userId, choose } = useApiClan();
  const directory = useClanDirectory(true);
  const navigate = useNavigate();
  const client = useQueryClient();
  const confirmNavigation = useConfirmNavigation();
  const [params, setParams] = useSearchParams();
  const pendingParams = useRef(params);
  useLayoutEffect(() => {
    pendingParams.current = params;
  }, [params]);
  const query = inboxQuery(params);
  const page = Number(query.get('page'));
  const filtered = Boolean(
    query.get('q') ||
    query.get('clanId') ||
    query.get('status') !== 'ALL' ||
    query.get('category') !== 'ALL',
  );
  const [search, setSearch] = useState(query.get('q') ?? '');
  const [settings, setSettings] = useState(false);
  const [selected, setSelected] = useState<PersonalNotice | null>(null);
  const notices = useQuery({
    queryKey: ['api', userId, 'personal-inbox', query.toString()],
    queryFn: ({ signal }) => repository.list(query, signal),
    retry: false,
  });
  const resultHeading = useRef<HTMLParagraphElement>(null);
  const [feedback, setFeedback] = useState('');
  const [confirmed, setConfirmed] = useState<{ key: string; revision: number }>();
  const listRef = useListMotion<HTMLDivElement>({
    scopeKey: userId,
    revision: notices.data?.content.map((n) => `${n.id}:${n.status}`).join('|') ?? '',
    layoutKey: query.toString(),
    enabled: notices.isSuccess,
    pending: notices.isPending,
    confirmed,
  });
  function filter(name: string, value: string) {
    const next = new URLSearchParams(pendingParams.current);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    pendingParams.current = next;
    setParams(next);
  }
  function invalidate() {
    void client.invalidateQueries({ queryKey: ['api', userId, 'personal-inbox'] });
    void client.invalidateQueries({ queryKey: ['api', userId, 'donation-notices'] });
    void client.invalidateQueries({ queryKey: ['api', userId, 'notifications'] });
  }
  const read = useMutation({
    mutationFn: async (ids: number[]) => {
      const epoch = tokenSessionEpoch();
      setFeedback('');
      const completed = await readNotificationBatch(
        ids,
        repository.read,
        (id) => {
          setConfirmed((last) => ({ key: String(id), revision: (last?.revision ?? 0) + 1 }));
          client.setQueryData(
            ['api', userId, 'personal-inbox', query.toString()],
            (previous: typeof notices.data) => {
              if (!previous) return previous;
              const row = previous.content.find((n) => n.id === id);
              if (!row || row.status === 'READ') return previous;
              const unreadOnly = query.get('status') === 'UNREAD';
              const total = previous.totalElements - (unreadOnly ? 1 : 0);
              const pages = Math.ceil(total / previous.pageSize);
              return {
                ...previous,
                unreadCount: Math.max(0, previous.unreadCount - 1),
                totalElements: total,
                totalPages: pages,
                last: previous.pageNumber + 1 >= pages,
                content: unreadOnly
                  ? previous.content.filter((n) => n.id !== id)
                  : previous.content.map((n) =>
                      n.id === id ? { ...n, status: 'READ' as const } : n,
                    ),
              };
            },
          );
          if (query.get('status') === 'UNREAD') resultHeading.current?.focus();
        },
        () => tokenSessionEpoch() === epoch,
      );
      return { epoch, count: completed.length };
    },
    onSuccess: ({ epoch, count }) => {
      if (tokenSessionEpoch() !== epoch) return;
      setFeedback(
        count === 1 ? 'Đã đánh dấu đã đọc.' : `Đã đánh dấu ${count} thông báo là đã đọc.`,
      );
      invalidate();
    },
    onError: (error) => {
      if (error instanceof NotificationReadBatchError)
        setFeedback(
          `Đã đánh dấu ${error.confirmedIds.length}/${error.requestedCount} thông báo. Các mục còn lại chưa được cập nhật.`,
        );
      invalidate();
    },
  });
  const open = useMutation({
    mutationFn: async (notice: PersonalNotice) => {
      const epoch = tokenSessionEpoch();
      let target: string | null = null;
      if (notice.category === 'EVENT') {
        await backendEventsRepository.detail(notice.clanId, notice.referenceId);
        target = `/events/${notice.referenceId}`;
      } else if (notice.category === 'DONATION') {
        const search = new URLSearchParams({ clanId: String(notice.clanId) });
        if (notice.referenceType === 'DONATION') {
          const donation = await donationApi.detail(notice.referenceId);
          if (donation.clanId !== notice.clanId) throw new Error('Thông báo không khớp dòng họ.');
          search.set('donationId', String(notice.referenceId));
          if (notice.kind === 'CAMPAIGN_CANCELLED' && donation.campaignId) {
            try {
              await donationApi.campaign(notice.clanId, donation.campaignId);
              search.delete('donationId');
              search.set('campaignId', String(donation.campaignId));
            } catch (error) {
              if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) throw error;
            }
          }
          if (notice.refundRequestId) search.set('refundRequestId', String(notice.refundRequestId));
          if (notice.issueId) search.set('issueId', String(notice.issueId));
        } else {
          await donationApi.campaign(notice.clanId, notice.referenceId);
          search.set('campaignId', String(notice.referenceId));
        }
        target = `/donations?${search}`;
      }
      if (epoch !== tokenSessionEpoch()) throw new Error('Phiên đăng nhập đã thay đổi.');
      if (notice.status !== 'READ') await repository.read(notice.id);
      return { notice, target, epoch };
    },
    onSuccess: ({ notice, target, epoch }) => {
      if (epoch !== tokenSessionEpoch()) return;
      invalidate();
      if (target) {
        if (notice.category === 'EVENT') choose(notice.clanId);
        void navigate(target);
      } else setSelected(notice);
    },
  });
  return (
    <div className="personal-inbox">
      <header className="personal-inbox-title">
        <h1>Thông báo</h1>
      </header>
      <section className="card personal-inbox-panel" aria-label="Hộp thư cá nhân">
        <div className="personal-inbox-filters">
          <form
            className="personal-inbox-search"
            onSubmit={(event) => {
              event.preventDefault();
              filter('q', search.trim());
            }}
          >
            <label className="sr-only" htmlFor="inbox-search">
              Tìm theo tiêu đề hoặc tên dòng họ
            </label>
            <div>
              <input
                id="inbox-search"
                type="search"
                maxLength={120}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm thông báo…"
              />
              <button className="button button-primary" type="submit">
                <Search size={17} /> Tìm kiếm
              </button>
            </div>
          </form>

          <label>
            Trạng thái
            <select
              aria-label="Trạng thái"
              value={query.get('status')!}
              onChange={(event) => filter('status', event.target.value)}
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="UNREAD">Chưa đọc</option>
              <option value="READ">Đã đọc</option>
            </select>
          </label>
          <label>
            Loại thông báo
            <select
              aria-label="Loại thông báo"
              value={query.get('category')!}
              onChange={(event) => filter('category', event.target.value)}
            >
              {Object.entries(categories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <details className="personal-inbox-extra">
          <summary>Lọc thêm</summary>
          <div className="personal-inbox-advanced">
            <label>
              Dòng họ
              <select
                aria-label="Dòng họ"
                value={query.get('clanId') ?? ''}
                onChange={(event) => filter('clanId', event.target.value)}
              >
                <option value="">Tất cả dòng họ</option>
                {directory.mine.map((clan) => (
                  <option key={clan.id} value={clan.id}>
                    {clan.name}
                  </option>
                ))}
                {query.get('clanId') &&
                  !directory.mine.some((clan) => String(clan.id) === query.get('clanId')) && (
                    <option value={query.get('clanId')!}>Dòng họ đã chọn</option>
                  )}
              </select>
            </label>
            <label>
              Sắp xếp
              <select
                aria-label="Sắp xếp"
                value={query.get('sort')!}
                onChange={(event) => filter('sort', event.target.value)}
              >
                <option value="newest">Mới nhất trước</option>
                <option value="oldest">Cũ nhất trước</option>
              </select>
            </label>
            {directory.error && (
              <WorkspaceProblem
                error={directory.error}
                scope="bộ lọc dòng họ"
                compact
                retry={directory.refetch}
              />
            )}
          </div>
        </details>
        <div className="personal-inbox-heading">
          <p role="status">
            <Bell size={18} aria-hidden="true" />
            {notices.isSuccess
              ? `${notices.data.unreadCount} tin chưa đọc${filtered ? ' theo bộ lọc' : ''}`
              : 'Hộp thư của bạn'}
          </p>
          <div className="inline-actions">
            <button
              className="button button-ghost"
              disabled={
                !notices.isSuccess ||
                read.isPending ||
                open.isPending ||
                !notices.data.content.some((n) => n.status === 'SENT')
              }
              onClick={() =>
                read.mutate(
                  notices.data?.content.filter((n) => n.status === 'SENT').map((n) => n.id) ?? [],
                )
              }
            >
              Đánh dấu trang này đã đọc
            </button>
            <button className="button button-secondary" onClick={() => setSettings(true)}>
              <Settings size={17} /> Cài đặt nhắc lịch
            </button>
          </div>
        </div>
        {feedback && <p role="status">{feedback}</p>}
        {(read.isError || open.isError) && (
          <WorkspaceProblem
            error={
              read.error instanceof NotificationReadBatchError
                ? read.error.originalError
                : (read.error ?? open.error)
            }
            scope="thông báo"
            compact
          />
        )}
        {notices.isPending ? (
          <WorkspaceSkeleton rows={4} label="Đang tải thông báo…" />
        ) : notices.isError ? (
          <WorkspaceProblem
            error={notices.error}
            scope="hộp thư"
            retry={() => void notices.refetch()}
          />
        ) : (
          <>
            <p
              ref={resultHeading}
              tabIndex={-1}
              className="personal-inbox-count notification-results"
            >
              {notices.data.totalElements} thông báo phù hợp
            </p>
            {notices.data.content.length === 0 ? (
              <div className="personal-inbox-empty">
                <Bell size={28} />
                <h2>{filtered ? 'Không có thông báo phù hợp' : 'Bạn chưa có thông báo nào'}</h2>
                <p>
                  {filtered
                    ? 'Thử đổi bộ lọc để tìm thông báo.'
                    : 'Tin về sự kiện, quyên góp và chuyển giao quyền sẽ hiện ở đây.'}
                </p>
                {filtered && (
                  <button
                    className="button button-secondary"
                    onClick={() => {
                      setParams({});
                      setSearch('');
                    }}
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            ) : (
              <div ref={listRef} className="personal-inbox-list" data-notification-results>
                {groupNotices(notices.data.content).map((group) => {
                  const unread = group.filter((n) => n.status !== 'READ');
                  const notice = unread[0] ?? group[0]!;
                  const Icon =
                    notice.category === 'EVENT'
                      ? CalendarDays
                      : notice.category === 'DONATION'
                        ? HandHeart
                        : Users;
                  return (
                    <article
                      key={notice.id}
                      data-list-key={String(notice.id)}
                      className={`notification-item ${notice.status === 'SENT' ? 'notification-unread' : ''}`}
                    >
                      <div className="notification-symbol">
                        <Icon size={20} />
                      </div>
                      <div className="notification-body">
                        <div className="notification-meta">
                          <Badge tone="green">{categories[notice.category]}</Badge>
                          <span>{notice.clanName}</span>
                          <span>{notice.status === 'READ' ? 'Đã đọc' : 'Chưa đọc'}</span>
                          <time dateTime={notice.createdAt}>
                            {formatVietnamDateTime(
                              notice.createdAt,
                              notice.category === 'EVENT' ? 'vietnam' : 'utc',
                            )}
                          </time>
                        </div>
                        <h3>{notice.title}</h3>
                        {notice.category === 'DONATION' && <p>{noticeText(notice.kind)}</p>}
                        {notice.category === 'SUCCESSION' && (
                          <p>
                            {notice.referenceType === 'PLAN'
                              ? 'Xem chỉ định và phản hồi theo vai trò của bạn.'
                              : 'Xem trạng thái và thời hạn chuyển giao.'}
                          </p>
                        )}
                        {group.length > 1 && (
                          <details>
                            <summary>
                              {group.length} cập nhật trên trang này · {unread.length} chưa đọc
                            </summary>
                            <ul>
                              {group.map((n) => (
                                <li key={n.id}>
                                  {formatVietnamDateTime(n.createdAt, 'utc')} · {n.title} ·{' '}
                                  {n.status === 'READ' ? 'Đã đọc' : 'Chưa đọc'}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        <div className="notification-item-actions">
                          <button
                            className="button button-secondary"
                            disabled={open.isPending || read.isPending}
                            onClick={() => open.mutate(notice)}
                          >
                            {notice.category === 'EVENT' ? 'Xem sự kiện' : 'Xem chi tiết'}
                          </button>
                          {notice.status !== 'READ' && (
                            <button
                              className="button button-ghost"
                              disabled={read.isPending || open.isPending}
                              onClick={() => read.mutate(unread.map((n) => n.id))}
                            >
                              {unread.length > 1
                                ? 'Đánh dấu đã đọc cả ' + unread.length + ' tin'
                                : 'Đánh dấu đã đọc'}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            <nav className="personal-inbox-pager" aria-label="Phân trang thông báo">
              <button
                className="button button-secondary"
                disabled={page === 0}
                onClick={() => filter('page', String(page - 1))}
              >
                Trang trước
              </button>
              <span>
                Trang {page + 1} / {Math.max(1, notices.data.totalPages)}
              </span>
              <button
                className="button button-secondary"
                disabled={notices.data.last}
                onClick={() => filter('page', String(page + 1))}
              >
                Trang sau
              </button>
            </nav>
          </>
        )}
      </section>
      {settings && (
        <PanelDialog
          title="Cài đặt nhắc lịch"
          onClose={() => confirmNavigation(() => setSettings(false))}
        >
          <NotificationPreferences />
        </PanelDialog>
      )}
      {selected && (
        <SuccessionNoticeDialog
          key={selected.id}
          notice={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
