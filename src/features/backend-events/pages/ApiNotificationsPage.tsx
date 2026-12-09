import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { Bell, CalendarDays, CheckCheck, Flame, Mail, Search, Settings, Users } from 'lucide-react';
import { Badge, EmptyState, PageHeading, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useListMotion } from '@/shared/lib/list-motion';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useApiClan, useClanDirectory } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { DonationNotices } from '@/features/backend-donations/pages/DonationNotices';
import { SuccessionNoticesCard } from '@/features/backend-succession/SuccessionNoticesCard';
import { backendEventsRepository as repository } from '../repository';
import { formatEventLong, vietnamWallClock, type EventType, type ServerEvent } from '../model';
import { GENERIC_REMINDER_TITLE } from '../reminders';
import { NotificationReadBatchError, readNotificationBatch } from '../read-batch';
import { eventTypeLabels } from './event-facts';
import '@/features/notifications/notifications.css';
import './api-events.css';

type Notice = {
  id: number;
  eventId: number;
  title: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'READ';
  createdAt: string;
};
type Found = { clanId: number; event: ServerEvent } | null;
type Tab = 'all' | 'unread' | EventType;

const typeOrder: EventType[] = ['MEMORIAL', 'CLAN_MEETING', 'CLAN_ACTIVITY', 'OTHER'];
const preferenceTexts: Record<EventType, string> = {
  MEMORIAL: 'Nhắc trước các ngày giỗ',
  CLAN_MEETING: 'Lịch họp của dòng họ',
  CLAN_ACTIVITY: 'Khuyến học, sinh hoạt, lễ hội',
  OTHER: 'Các dịp khác của dòng họ',
};

/** The inbox item carries no clan, so its event is looked up in the clans this account reads. */
async function findEvent(eventId: number, clanIds: number[], signal: AbortSignal): Promise<Found> {
  for (const clanId of clanIds) {
    try {
      return { clanId, event: await repository.detail(clanId, eventId, signal) };
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 403)) continue;
      throw error;
    }
  }
  return null;
}

/** “20/10 · 18:41” from the server clock, without converting time zones. */
function shortStamp(value: string) {
  const match = /^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[2]}/${match[1]} · ${match[3]}:${match[4]}` : '';
}

function dayGroup(createdAt: string, today: string) {
  const day = createdAt.slice(0, 10);
  if (day === today) return 'Hôm nay';
  const t = new Date(`${today}T00:00:00Z`).getTime();
  const d = new Date(`${day}T00:00:00Z`).getTime();
  const diff = Math.round((t - d) / 86_400_000);
  if (diff === 1) return 'Hôm qua';
  if (diff < 7) return 'Trong tuần này';
  return 'Trước đó';
}

function NoticeRow({
  notice,
  clanIds,
  clanNames,
  onOpen,
  onRead,
  reading,
  found,
}: {
  notice: Notice;
  clanIds: number[];
  clanNames: Map<number, string>;
  onOpen: (notice: Notice, found: Found) => void;
  onRead: (id: number) => void;
  reading: boolean;
  found: (eventId: number, value: Found) => void;
}) {
  const { userId } = useApiClan();
  const lookup = useQuery({
    queryKey: ['api', userId, 'notice-event', notice.eventId, clanIds],
    queryFn: ({ signal }) => findEvent(notice.eventId, clanIds, signal),
    enabled: clanIds.length > 0,
    retry: false,
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    if (lookup.data !== undefined) found(notice.eventId, lookup.data);
  }, [found, lookup.data, notice.eventId]);
  const event = lookup.data?.event;
  const read = notice.status === 'READ';
  const title =
    notice.title.trim() !== GENERIC_REMINDER_TITLE
      ? notice.title
      : (event?.name ?? (lookup.isPending ? 'Đang tải sự kiện…' : 'Lời nhắc sự kiện của dòng họ'));
  const memorial = event?.type === 'MEMORIAL';
  return (
    <article
      className={`notification-item ${read ? '' : 'notification-unread'}`}
      data-list-key={String(notice.id)}
    >
      <div className="notification-symbol">
        {memorial ? <Flame size={20} /> : <CalendarDays size={20} />}
      </div>
      <div className="notification-body">
        <div className="notification-meta">
          <Badge tone={memorial ? 'gold' : 'green'}>
            {event ? eventTypeLabels[event.type] : 'Nhắc lịch'}
          </Badge>
          <span>
            {lookup.data
              ? (clanNames.get(lookup.data.clanId) ?? 'Dòng họ của bạn')
              : 'Dòng họ của bạn'}
          </span>
          <span className="notification-read-state">{read ? 'Đã đọc' : 'Chưa đọc'}</span>
          <time dateTime={notice.createdAt}>{shortStamp(notice.createdAt)}</time>
        </div>
        <h3>{title}</h3>
        <p>
          {event
            ? event.startTime
              ? `Diễn ra ${formatEventLong(event.startTime)}${event.status === 'CANCELLED' ? ' — sự kiện đã hủy' : ''}.`
              : 'Sự kiện chưa ấn định thời gian.'
            : lookup.isError
              ? 'Chưa tải được thông tin sự kiện.'
              : lookup.isPending
                ? ''
                : 'Sự kiện không còn hiển thị với tài khoản của bạn.'}
        </p>
        <div className="notification-item-actions">
          <button
            className="button button-secondary"
            type="button"
            disabled={!lookup.data}
            onClick={() => onOpen(notice, lookup.data ?? null)}
          >
            Xem sự kiện
          </button>
          {!read && (
            <button
              className="button button-ghost"
              type="button"
              disabled={reading}
              onClick={() => onRead(notice.id)}
            >
              Đánh dấu đã đọc
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function Preferences() {
  const { userId } = useApiClan();
  const client = useQueryClient();
  const preferences = useQuery({
    queryKey: ['api', userId, 'notification-preferences'],
    queryFn: ({ signal }) => repository.preferences(signal),
    retry: false,
  });
  const initial = useMemo(
    () =>
      Object.fromEntries(
        typeOrder.map((type) => [
          type,
          preferences.data?.find((item) => item.eventType === type)?.enabled ?? true,
        ]),
      ) as Record<EventType, boolean>,
    [preferences.data],
  );
  const [values, setValues] = useState<Record<EventType, boolean> | null>(null);
  const current = values ?? initial;
  const dirty = typeOrder.some((type) => current[type] !== initial[type]);
  const save = useMutation({
    mutationFn: async () => {
      for (const type of typeOrder)
        if (current[type] !== initial[type]) await repository.preference(type, current[type]);
    },
    onSuccess: async () => {
      guard.markClean();
      await client.invalidateQueries({ queryKey: ['api', userId, 'notification-preferences'] });
      setValues(null);
    },
  });
  const guard = useUnsavedChanges({
    dirty,
    pending: save.isPending,
    description: 'Bạn đang chỉnh cài đặt thông báo.',
  });
  return (
    <section className="card notification-side-card">
      <h2>Cài đặt thông báo</h2>
      {preferences.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải cài đặt…" />
      ) : preferences.isError ? (
        <WorkspaceProblem
          error={preferences.error}
          scope="cài đặt thông báo"
          compact
          retry={() => void preferences.refetch()}
        />
      ) : (
        <>
          {typeOrder.map((type) => (
            <label className="notification-preference" key={type}>
              <span>
                <strong>{eventTypeLabels[type]}</strong>
                <small>{preferenceTexts[type]}</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={current[type]}
                disabled={save.isPending}
                onChange={(event) => {
                  save.reset();
                  setValues({ ...current, [type]: event.target.checked });
                }}
              />
            </label>
          ))}
          <button
            className="button button-primary full-width"
            type="button"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? 'Đang lưu…' : 'Lưu cài đặt'}
          </button>
          {save.isSuccess && !dirty && (
            <p className="notification-feedback" role="status">
              <SavedMark size={17} /> Đã lưu cài đặt thông báo.
            </p>
          )}
          {save.isError && (
            <WorkspaceProblem error={save.error} scope="cài đặt thông báo" compact />
          )}
        </>
      )}
      <p className="notification-local-note">
        Thông báo sự kiện hiện được gửi trực tiếp trong ứng dụng theo lịch ban tổ chức đặt.
      </p>
      <Link className="button button-secondary full-width" to="/settings/privacy">
        <Settings size={16} />
        Cài đặt dòng họ
      </Link>
    </section>
  );
}

export function ApiNotificationsPage() {
  const { userId } = useApiClan();
  return <NotificationInbox key={userId} />;
}

function NotificationInbox() {
  const { userId, clanId, choose } = useApiClan();
  const directory = useClanDirectory(true);
  const navigate = useNavigate();
  const confirmNavigation = useConfirmNavigation();
  const client = useQueryClient();
  const [tab, setTab] = useState<Tab>('all');
  const [family, setFamily] = useState<'all' | number>('all');
  const [search, setSearch] = useState('');
  const [oldest, setOldest] = useState(false);
  const [notice, setNotice] = useState<{ text: string; success: boolean } | null>(null);
  const [confirmed, setConfirmed] = useState<{ key: string; revision: number }>();
  const resultsStatus = useRef<HTMLParagraphElement>(null);
  const resolved = useRef(new Map<number, Found>());
  const [, setVersion] = useState(0);
  const clanIds = useMemo(() => {
    const mine = directory.mine.map((clan) => clan.id);
    return clanId && !mine.includes(clanId)
      ? [clanId, ...mine]
      : clanId
        ? [clanId, ...mine.filter((id) => id !== clanId)]
        : mine;
  }, [directory.mine, clanId]);
  const clanNames = useMemo(
    () => new Map(directory.clans.map((clan) => [clan.id, clan.name])),
    [directory.clans],
  );
  const inbox = useInfiniteQuery({
    queryKey: ['api', userId, 'inbox'],
    queryFn: ({ pageParam, signal }) => repository.inbox(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    retry: false,
  });
  const items = useMemo(
    () => (inbox.isError ? [] : (inbox.data?.pages.flatMap((page) => page.content) ?? [])),
    [inbox.data, inbox.isError],
  );
  const remember = useCallback((eventId: number, value: Found) => {
    if (resolved.current.get(eventId) !== value) {
      resolved.current.set(eventId, value);
      setVersion((version) => version + 1);
    }
  }, []);
  const read = useMutation({
    onMutate: () => {
      setNotice(null);
      return { epoch: tokenSessionEpoch(), origin: document.activeElement };
    },
    mutationFn: (ids: number[]) => {
      const epoch = tokenSessionEpoch();
      return readNotificationBatch(
        ids,
        repository.read,
        (id) => {
          // The server has acknowledged this item: this is not an optimistic read marker.
          client.setQueryData<InfiniteData<Awaited<ReturnType<typeof repository.inbox>>>>(
            ['api', userId, 'inbox'],
            (previous) =>
              previous && {
                ...previous,
                pages: previous.pages.map((page) => ({
                  ...page,
                  content: page.content.map((item) =>
                    item.id === id ? { ...item, status: 'READ' as const } : item,
                  ),
                })),
              },
          );
          setConfirmed((previous) => ({
            key: String(id),
            revision: (previous?.revision ?? 0) + 1,
          }));
        },
        () => tokenSessionEpoch() === epoch,
      );
    },
    onSuccess: (ids, _, context) => {
      if (context?.epoch !== tokenSessionEpoch()) return;
      setNotice({
        text:
          ids.length > 1 ? `Đã đánh dấu ${ids.length} thông báo là đã đọc.` : 'Đã đánh dấu đã đọc.',
        success: true,
      });
    },
    onError: (error, _, context) => {
      if (context?.epoch !== tokenSessionEpoch()) return;
      if (error instanceof NotificationReadBatchError && error.confirmedIds.length) {
        setNotice({
          text: `Đã đánh dấu ${error.confirmedIds.length}/${error.requestedCount} thông báo. Các mục còn lại chưa được cập nhật.`,
          success: false,
        });
      }
    },
    onSettled: async (_, __, ___, context) => {
      if (context?.epoch !== tokenSessionEpoch()) return;
      await client.invalidateQueries({ queryKey: ['api', userId, 'inbox'] });
      if (
        context.origin &&
        !context.origin.isConnected &&
        document.activeElement === document.body
      ) {
        resultsStatus.current?.focus({ preventScroll: true });
      }
    },
  });
  const today = vietnamWallClock(new Date()).slice(0, 10);
  const unread = items.filter((item) => item.status !== 'READ');
  const typeOf = (eventId: number) => resolved.current.get(eventId)?.event.type;
  const words = foldVietnamese(search).split(/\s+/).filter(Boolean);
  const filtered = items
    .filter((item) =>
      tab === 'all'
        ? true
        : tab === 'unread'
          ? item.status !== 'READ'
          : typeOf(item.eventId) === tab,
    )
    .filter((item) => family === 'all' || resolved.current.get(item.eventId)?.clanId === family)
    .filter((item) => {
      if (!words.length) return true;
      const eventName = resolved.current.get(item.eventId)?.event.name ?? '';
      const haystack = foldVietnamese(`${item.title ?? ''} ${eventName}`);
      return words.every((word) => haystack.includes(word));
    })
    .sort((a, b) =>
      oldest ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt),
    );
  const groups = [...new Set(filtered.map((item) => dayGroup(item.createdAt, today)))];
  const listMotion = useListMotion<HTMLDivElement>({
    scopeKey: `notifications:${userId}`,
    revision: filtered.map((item) => item.id).join(','),
    layoutKey: `${tab}:${family}:${oldest}`,
    enabled: Boolean(inbox.data) && !inbox.isError,
    // Confirmed per-item reads can move the remaining rows during a batch. Ordinary
    // background fetches stay still; the account inbox is deliberately not clan-scoped.
    pending: inbox.isFetching && !read.isPending,
    confirmed,
  });
  const open = (item: Notice, found: Found) => {
    if (!found) return;
    confirmNavigation(() => {
      if (item.status !== 'READ') read.mutate([item.id]);
      if (found.clanId !== clanId) choose(found.clanId);
      void navigate(`/events/${found.event.id}`);
    });
  };
  const memorials = items.filter((item) => typeOf(item.eventId) === 'MEMORIAL').length;
  return (
    <div className="notifications-page">
      <PageHeading
        title="Thông báo"
        description="Lời nhắc sự kiện từ các dòng họ bạn tham gia, gửi theo lịch ban tổ chức đã đặt."
        actions={
          <button
            className="button button-secondary"
            type="button"
            disabled={!unread.length || read.isPending}
            onClick={() => read.mutate(unread.map((item) => item.id))}
          >
            <CheckCheck size={18} />
            {read.isPending
              ? 'Đang đánh dấu…'
              : inbox.hasNextPage
                ? 'Đánh dấu các mục đã tải'
                : 'Đánh dấu tất cả đã đọc'}
          </button>
        }
      />
      <div className="notification-layout">
        <section className="notification-main" aria-label="Danh sách thông báo">
          <div className="card notification-filters">
            <label>
              <Users size={19} />
              <span>Dòng họ</span>
              <select
                className="select"
                value={family}
                onChange={(event) =>
                  setFamily(event.target.value === 'all' ? 'all' : Number(event.target.value))
                }
              >
                <option value="all">Tất cả dòng họ</option>
                {directory.mine.map((clan) => (
                  <option key={clan.id} value={clan.id}>
                    {clan.name}
                  </option>
                ))}
              </select>
            </label>
            <select
              className="select notification-sort"
              aria-label="Sắp xếp thông báo"
              value={oldest ? 'oldest' : 'newest'}
              onChange={(event) => setOldest(event.target.value === 'oldest')}
            >
              <option value="newest">Mới nhất trước</option>
              <option value="oldest">Cũ nhất trước</option>
            </select>
          </div>
          <label className="notification-search">
            <Search size={18} />
            <input
              className="input"
              aria-label="Tìm thông báo"
              placeholder="Tìm theo tên sự kiện…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="notification-tabs" aria-label="Lọc thông báo">
            {(
              [
                ['all', `Tất cả (${items.length})`],
                ['unread', `Chưa đọc (${unread.length})`],
                ...typeOrder.map((type) => [type, eventTypeLabels[type]] as const),
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                onClick={() => setTab(value as Tab)}
              >
                {label}
              </button>
            ))}
          </div>
          {read.isPending ? (
            <p className="notification-feedback" role="status">
              Đang cập nhật trạng thái đã đọc…
            </p>
          ) : (
            notice &&
            !inbox.isError && (
              <p className="notification-feedback" role="status">
                {notice.success && <SavedMark size={17} />} {notice.text}
              </p>
            )
          )}
          {read.isError && (
            <WorkspaceProblem
              error={
                read.error instanceof NotificationReadBatchError
                  ? read.error.originalError
                  : read.error
              }
              scope="thông báo"
              compact
            />
          )}
          <p
            className="notification-results"
            role="status"
            aria-live="polite"
            ref={resultsStatus}
            tabIndex={-1}
          >
            {inbox.isError ? (
              'Chưa tải được danh sách thông báo.'
            ) : (
              <>
                Hiển thị <strong>{filtered.length}</strong> trong{' '}
                {inbox.data?.pages[0]?.totalElements ?? items.length} thông báo
              </>
            )}
          </p>
          <div
            ref={listMotion}
            data-notification-results=""
            className="card notification-list"
            aria-busy={read.isPending || inbox.isFetching}
          >
            {inbox.isPending ? (
              <WorkspaceSkeleton rows={3} label="Đang tải thông báo…" />
            ) : inbox.isError ? (
              <WorkspaceProblem
                error={inbox.error}
                scope="thông báo"
                retry={() => void inbox.refetch()}
              />
            ) : filtered.length ? (
              groups.map((group) => (
                <section key={group} aria-label={group}>
                  <h2 className="notification-group-heading">
                    {group}
                    <span>
                      {
                        filtered.filter(
                          (item) =>
                            dayGroup(item.createdAt, today) === group && item.status !== 'READ',
                        ).length
                      }{' '}
                      chưa đọc
                    </span>
                  </h2>
                  {filtered
                    .filter((item) => dayGroup(item.createdAt, today) === group)
                    .map((item) => (
                      <NoticeRow
                        key={item.id}
                        notice={item}
                        clanIds={clanIds}
                        clanNames={clanNames}
                        reading={read.isPending}
                        onRead={(id) => read.mutate([id])}
                        onOpen={open}
                        found={remember}
                      />
                    ))}
                </section>
              ))
            ) : (
              <EmptyState
                title={items.length ? 'Không có thông báo phù hợp' : 'Bạn chưa có thông báo'}
                description={
                  items.length
                    ? 'Thử đổi bộ lọc hoặc tìm bằng từ khóa khác.'
                    : 'Lời nhắc sự kiện của dòng họ sẽ xuất hiện ở đây khi tới lịch.'
                }
                action={
                  items.length ? (
                    <button
                      className="button button-secondary"
                      onClick={() => {
                        setTab('all');
                        setFamily('all');
                        setSearch('');
                      }}
                    >
                      Xem tất cả
                    </button>
                  ) : (
                    <Link className="button button-secondary" to="/events">
                      Xem lịch sự kiện
                    </Link>
                  )
                }
              />
            )}
          </div>
          {inbox.hasNextPage && (
            <button
              className="button button-ghost notification-load-more"
              type="button"
              disabled={inbox.isFetchingNextPage}
              onClick={() => void inbox.fetchNextPage()}
            >
              {inbox.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm thông báo'}
            </button>
          )}
        </section>
        <aside className="notification-sidebar">
          <section className="card notification-side-card">
            <h2>Tổng quan</h2>
            <button
              className="notification-summary-row"
              type="button"
              aria-pressed={tab === 'unread'}
              onClick={() => setTab('unread')}
            >
              <span>
                <Mail size={18} />
                Chưa đọc
              </span>
              <strong>{unread.length}</strong>
            </button>
            <button
              className="notification-summary-row"
              type="button"
              aria-pressed={tab === 'MEMORIAL'}
              onClick={() => setTab('MEMORIAL')}
            >
              <span>
                <Flame size={18} />
                Nhắc ngày giỗ
              </span>
              <strong>{memorials}</strong>
            </button>
            <button
              className="notification-summary-row"
              type="button"
              aria-pressed={tab === 'all'}
              onClick={() => setTab('all')}
            >
              <span>
                <Bell size={18} />
                Tất cả lời nhắc
              </span>
              <strong>{items.length}</strong>
            </button>
          </section>
          <DonationNotices />
          <SuccessionNoticesCard />
          <Preferences />
        </aside>
      </div>
    </div>
  );
}
