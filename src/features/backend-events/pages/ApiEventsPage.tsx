import { EventBranchLabel, useEventBranches } from './EventBranchField';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarCheck2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileClock,
  Flame,
  LayoutList,
  MapPin,
  Pencil,
  Plus,
  Search,
  UserRound,
  Users,
} from 'lucide-react';
import { Badge, EmptyState } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { intentProps } from '@/shared/lib/intent';
import { MonthCalendar, calendarDayLabel } from './MonthCalendar';
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { useTreeFacts } from '@/features/backend-members/queries';
import {
  eventDateParts,
  formatEventLong,
  type EventType,
  type ServerEvent,
  type ServerLocation,
} from '../model';
import {
  coversDay,
  currentMonth,
  eventBadge,
  eventTypeLabels,
  timeRangeLabel,
  timeState,
  type TimeState,
} from './event-facts';
import {
  nowAndLater,
  useEventCount,
  useEventIntent,
  useLocations,
  useMonthEvents,
  useUpcomingEvents,
} from './queries';
import { PlacesSheet } from './PlacesSheet';
import { AnniversaryDirectoryDialog } from './AnniversaryDirectoryDialog';
import { EventRecurrenceDialog } from './EventRecurrenceDialog';
import '@/features/events/events.css';
import './api-events.css';

type StatusFilter = 'all' | TimeState | 'draft' | 'cancelled';
const pad = (value: number) => String(value).padStart(2, '0');

function parseMonth(value: string | null) {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  if (!match) return currentMonth();
  const month = Number(match[2]);
  const year = Number(match[1]);
  return year >= 100 && year <= 9999 && month >= 1 && month <= 12
    ? { year, month }
    : currentMonth();
}

function EventCard({
  event,
  owner,
  location,
  memberName,
  now,
  warm,
}: {
  event: ServerEvent;
  owner: boolean;
  warm: (eventId: number) => void;
  location?: ServerLocation;
  memberName?: string;
  now: string;
}) {
  const badge = eventBadge(event, now);
  const memorial = event.type === 'MEMORIAL';
  return (
    <article
      className={`event-card card${memorial ? ' event-card-memorial' : ''}${event.status === 'CANCELLED' ? ' is-cancelled' : ''}`}
    >
      <div className="event-card-labels">
        <span className={`event-category${memorial ? ' event-category-gold' : ''}`}>
          {eventTypeLabels[event.type]}
        </span>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </div>
      <p>
        <EventBranchLabel branchId={event.branchId} />
      </p>
      <h3>
        <Link to={`/events/${event.id}`} {...intentProps(() => warm(event.id))}>
          <Shared name={sharedName.event(event.id)}>
            <span className="vt-text">{event.name}</span>
          </Shared>
        </Link>
      </h3>
      <p className="event-card-time">
        <CalendarDays size={17} aria-hidden="true" />
        <time dateTime={event.startTime ?? undefined}>
          {event.startTime
            ? `${formatEventLong(event.startTime).split(' · ')[0]} · ${timeRangeLabel(event)}`
            : 'Chưa ấn định thời gian'}
        </time>
      </p>
      <p>
        <MapPin size={17} aria-hidden="true" />
        {location ? location.name : 'Chưa chọn địa điểm'}
      </p>
      {memberName && (
        <p>
          <UserRound size={17} aria-hidden="true" />
          {memorial ? 'Giỗ' : 'Liên quan'}: {memberName}
        </p>
      )}
      <div className="event-card-footer">
        <Link
          className="button button-secondary"
          to={`/events/${event.id}`}
          {...intentProps(() => warm(event.id))}
        >
          Xem chi tiết
        </Link>
        {owner && event.status !== 'CANCELLED' && (
          <Link className="button button-ghost" to={`/events/${event.id}/edit`}>
            <Pencil size={16} aria-hidden="true" />
            Chỉnh sửa
          </Link>
        )}
      </div>
    </article>
  );
}

export function ApiEventsPage() {
  const { userId, clanId, tree } = useActiveClan();
  return <EventsDirectory key={`${userId}:${clanId}:${tree?.id ?? 'none'}`} />;
}

function EventsDirectory() {
  const { clan, clanId, isOwner, canManageEvents, tree } = useActiveClan();
  const warm = useEventIntent(clanId);
  const access = useEventBranches(canManageEvents === false);
  const owner = canManageEvents === true;
  const [params, setParams] = useSearchParams();
  const { year, month } = parseMonth(params.get('month'));
  const view = params.get('view') === 'list' ? 'list' : 'calendar';
  const viewGlide = useGlide<HTMLDivElement>(view);
  const type = (params.get('type') ?? 'all') as EventType | 'all';
  const status = (params.get('status') ?? 'all') as StatusFilter;
  const [search, setSearch] = useState('');
  const [placesOpen, setPlacesOpen] = useState(false);
  const [anniversariesOpen, setAnniversariesOpen] = useState(false);
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [daySelection, setDaySelection] = useState<{ month: string; key: string } | null>(null);
  const monthKey = `${String(year).padStart(4, '0')}-${pad(month)}`;
  const selectedDay =
    view === 'calendar' && daySelection?.month === monthKey ? daySelection.key : null;
  const pageTitle = useRef<HTMLHeadingElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const focusedResult = useRef<HTMLElement | null>(null);
  const update = (patch: Record<string, string | null>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(patch))
          if (value === null || value === 'all') next.delete(key);
          else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  const serverStatus =
    status === 'draft' ? 'DRAFT' : status === 'cancelled' ? 'CANCELLED' : undefined;
  const monthEvents = useMonthEvents(clanId, year, month, {
    type: type === 'all' ? undefined : type,
    status: serverStatus,
  });
  const locations = useLocations(clanId);
  const people = useTreeFacts(tree?.id);
  const { now, later } = nowAndLater();
  const yearLater = nowAndLater(1).later;
  const upcoming = useEventCount(clanId, 'upcoming', { status: 'PUBLISHED', from: now, to: later });
  const upcomingList = useUpcomingEvents(clanId);
  const memorials = useEventCount(clanId, 'memorials', {
    status: 'PUBLISHED',
    type: 'MEMORIAL',
    from: now,
    to: yearLater,
  });
  const drafts = useEventCount(clanId, 'drafts', { status: 'DRAFT' }, access.canCreate);
  const past = useEventCount(
    clanId,
    'past',
    { status: 'PUBLISHED', from: '1900-01-01T00:00:00', to: now },
    !owner,
  );
  const filtered = useMemo(() => {
    const words = foldVietnamese(search).split(/\s+/).filter(Boolean);
    // Previous results belong to the previous request's month/filters, not this heading.
    if (monthEvents.isPlaceholderData || monthEvents.isError) return [];
    return (monthEvents.data?.content ?? []).filter((event) => {
      if (status === 'upcoming' || status === 'ongoing' || status === 'past')
        if (event.status !== 'PUBLISHED' || timeState(event, now) !== status) return false;
      if (status === 'all' && event.status === 'CANCELLED') return false;
      if (!words.length) return true;
      const text = foldVietnamese(
        `${event.name} ${event.locationId ? (locations.data?.byId.get(event.locationId)?.name ?? '') : ''}`,
      );
      return words.every((word) => text.includes(word));
    });
  }, [
    monthEvents.data,
    monthEvents.isPlaceholderData,
    monthEvents.isError,
    status,
    search,
    locations.data,
    now,
  ]);
  const loadingMonth = monthEvents.isPending || monthEvents.isPlaceholderData;
  const displayed = selectedDay
    ? filtered.filter((event) => coversDay(event, selectedDay))
    : filtered;
  const upcomingFallback =
    !loadingMonth &&
    displayed.length === 0 &&
    !selectedDay &&
    !search &&
    type === 'all' &&
    status === 'all' &&
    (upcomingList.data?.content.length ?? 0) > 0
      ? upcomingList.data!.content
      : null;
  const nextUpcomingDate = upcomingFallback?.[0]
    ? eventDateParts(upcomingFallback[0].startTime)
    : null;
  const displayedRevision = displayed.map((event) => event.id).join(',');
  useEffect(() => {
    const previous = focusedResult.current;
    if (previous && !previous.isConnected) {
      focusedResult.current = null;
      if (document.activeElement === document.body)
        (resultsHeading.current ?? pageTitle.current)?.focus({ preventScroll: true });
    }
  }, [displayedRevision, loadingMonth, monthEvents.isError, selectedDay, view]);
  const changeMonth = (offset: number) => {
    const total = year * 12 + (month - 1) + offset;
    if (total < 100 * 12 || total > 9999 * 12 + 11) return;
    setDaySelection(null);
    update({
      month: `${String(Math.floor(total / 12)).padStart(4, '0')}-${pad((total % 12) + 1)}`,
    });
  };
  const resetFilters = () => {
    setDaySelection(null);
    setSearch('');
    update({ type: null, status: null });
  };
  /** The person the event is for, with their generation so the right profile is clear. */
  const memberName = (event: ServerEvent) => {
    const node = event.relatedMemberId ? people.facts?.byId.get(event.relatedMemberId) : undefined;
    if (!node) return undefined;
    const generation = people.facts?.generations.of.get(node.id);
    return generation ? `${node.fullName} (đời ${generation})` : node.fullName;
  };
  const count = (value: number | undefined, pending: boolean) =>
    pending ? <span className="members-stat-pending" aria-label="Đang tải" /> : (value ?? '—');
  const heading =
    status === 'draft'
      ? 'Bản nháp trong tháng'
      : status === 'cancelled'
        ? 'Sự kiện đã hủy'
        : status === 'past'
          ? 'Sự kiện đã kết thúc'
          : status === 'upcoming'
            ? 'Sự kiện sắp diễn ra'
            : 'Sự kiện trong tháng';

  return (
    <div className="events-page api-events-page">
      <header className="events-page-header">
        <div>
          <h1 ref={pageTitle} tabIndex={-1}>
            Sự kiện dòng họ
          </h1>
        </div>
        <div className="events-header-actions">
          <span className="event-scope-pill">
            <Users size={14} aria-hidden="true" />
            {clan.name}
          </span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setAnniversariesOpen(true)}
          >
            <Flame size={17} aria-hidden="true" />
            Danh sách ngày giỗ
          </button>
          {access.canCreate && (
            <div className="events-header-buttons">
              <button
                type="button"
                className="button button-secondary"
                disabled={!owner}
                onClick={() => setRecurrenceOpen(true)}
              >
                <CalendarCheck2 size={17} aria-hidden="true" />
                Sự kiện định kỳ
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={!isOwner}
                onClick={() => setPlacesOpen(true)}
              >
                <MapPin size={17} aria-hidden="true" />
                Địa điểm
              </button>
              <Link className="button button-primary" to="/events/new">
                <Plus size={18} aria-hidden="true" />
                Tạo sự kiện
              </Link>
            </div>
          )}
        </div>
      </header>
      {placesOpen && isOwner && <PlacesSheet onClose={() => setPlacesOpen(false)} />}
      {anniversariesOpen && (
        <AnniversaryDirectoryDialog onClose={() => setAnniversariesOpen(false)} />
      )}
      {recurrenceOpen && owner && (
        <EventRecurrenceDialog onClose={() => setRecurrenceOpen(false)} />
      )}
      <div className="api-event-kpi-strip" aria-label="Thống kê sự kiện">
        <button
          type="button"
          className={`api-event-kpi-chip${status === 'upcoming' ? ' is-active' : ''}`}
          aria-pressed={status === 'upcoming'}
          onClick={() => {
            setDaySelection(null);
            update({ status: status === 'upcoming' ? null : 'upcoming' });
          }}
        >
          <CalendarDays size={15} aria-hidden="true" />
          <span>Sự kiện sắp tới</span>
          <strong>{count(upcoming.data, upcoming.isPending)}</strong>
        </button>
        <button
          type="button"
          className={`api-event-kpi-chip is-gold${type === 'MEMORIAL' ? ' is-active' : ''}`}
          aria-pressed={type === 'MEMORIAL'}
          onClick={() => {
            setDaySelection(null);
            update({ type: type === 'MEMORIAL' ? null : 'MEMORIAL' });
          }}
        >
          <Flame size={15} aria-hidden="true" />
          <span>Ngày giỗ (12 tháng)</span>
          <strong>{count(memorials.data, memorials.isPending)}</strong>
        </button>
        <span className="api-event-kpi-chip is-static">
          <LayoutList size={15} aria-hidden="true" />
          <span>
            Tháng {month}/{year}
          </span>
          <strong>
            {count(
              monthEvents.isError
                ? undefined
                : monthEvents.data?.content.filter((event) => event.status !== 'CANCELLED').length,
              loadingMonth,
            )}
          </strong>
        </span>
        {access.canCreate ? (
          <button
            type="button"
            className={`api-event-kpi-chip${status === 'draft' ? ' is-active' : ''}`}
            aria-pressed={status === 'draft'}
            onClick={() => {
              setDaySelection(null);
              update({ status: status === 'draft' ? null : 'draft' });
            }}
          >
            <FileClock size={15} aria-hidden="true" />
            <span>Bản nháp</span>
            <strong>{count(drafts.data, drafts.isPending)}</strong>
          </button>
        ) : (
          <button
            type="button"
            className={`api-event-kpi-chip${status === 'past' ? ' is-active' : ''}`}
            aria-pressed={status === 'past'}
            onClick={() => {
              setDaySelection(null);
              update({ status: status === 'past' ? null : 'past' });
            }}
          >
            <CalendarCheck2 size={15} aria-hidden="true" />
            <span>Đã diễn ra</span>
            <strong>{count(past.data, past.isPending)}</strong>
          </button>
        )}
      </div>
      <div className="event-toolbar card">
        <div className="event-toolbar-main">
          <div ref={viewGlide.ref} className="event-view-toggle" aria-label="Cách hiển thị sự kiện">
            <button
              type="button"
              aria-pressed={view === 'calendar'}
              onClick={() => update({ view: null })}
            >
              <CalendarDays size={17} aria-hidden="true" />
              Lịch tháng
            </button>
            <button
              type="button"
              aria-pressed={view === 'list'}
              onClick={() => {
                setDaySelection(null);
                update({ view: 'list' });
              }}
            >
              <LayoutList size={17} aria-hidden="true" />
              Danh sách
            </button>
            {viewGlide.pill}
          </div>
          <label className="event-search">
            <Search size={17} aria-hidden="true" />
            <input
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm theo tên hoặc địa điểm…"
              aria-label="Tìm sự kiện"
            />
          </label>
        </div>
        <div className="event-toolbar-filters">
          <select
            className="select"
            aria-label="Loại sự kiện"
            value={type}
            onChange={(event) => {
              setDaySelection(null);
              update({ type: event.target.value });
            }}
          >
            <option value="all">Loại sự kiện: Tất cả</option>
            {(Object.keys(eventTypeLabels) as EventType[]).map((value) => (
              <option key={value} value={value}>
                {eventTypeLabels[value]}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Trạng thái sự kiện"
            value={status}
            onChange={(event) => {
              setDaySelection(null);
              update({ status: event.target.value });
            }}
          >
            <option value="all">Trạng thái: Tất cả</option>
            <option value="upcoming">Sắp diễn ra</option>
            <option value="ongoing">Đang diễn ra</option>
            <option value="past">Đã kết thúc</option>
            <option value="cancelled">Đã hủy</option>
            {access.canCreate && <option value="draft">Bản nháp</option>}
          </select>
          <button className="button button-ghost" type="button" onClick={resetFilters}>
            Đặt lại bộ lọc
          </button>
        </div>
      </div>
      {view === 'list' && (
        <div className="event-list-month">
          <h2>
            Tháng {month} năm {year}
          </h2>
          <div className="inline-actions">
            <button
              className="button button-secondary event-icon-button"
              type="button"
              aria-label="Tháng trước"
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeft size={19} />
            </button>
            <button
              className="button button-secondary event-icon-button"
              type="button"
              aria-label="Tháng sau"
              onClick={() => changeMonth(1)}
            >
              <ChevronRight size={19} />
            </button>
          </div>
        </div>
      )}
      {monthEvents.isError ? (
        <WorkspaceProblem
          error={monthEvents.error}
          scope="lịch sự kiện"
          retry={() => void monthEvents.refetch()}
        />
      ) : (
        <div className={view === 'calendar' ? 'event-calendar-layout' : 'event-list-layout'}>
          {view === 'calendar' && (
            <MonthCalendar
              warm={warm}
              year={year}
              month={month}
              items={filtered}
              selectedDay={selectedDay}
              pending={monthEvents.isFetching}
              onSelectDay={(key) => setDaySelection({ month: monthKey, key })}
              onChangeMonth={changeMonth}
              onToday={() => {
                setDaySelection(null);
                update({ month: null });
              }}
            />
          )}
          <section
            className="event-results"
            aria-label="Sự kiện phù hợp"
            aria-busy={monthEvents.isFetching}
            onFocusCapture={(event) => {
              focusedResult.current = event.target instanceof HTMLElement ? event.target : null;
            }}
          >
            <div className="event-results-heading">
              <h2 ref={resultsHeading} tabIndex={-1}>
                {selectedDay
                  ? `Sự kiện ngày ${calendarDayLabel(selectedDay)}`
                  : upcomingFallback
                    ? 'Sự kiện sắp tới'
                    : heading}
              </h2>
              <Badge>
                {loadingMonth
                  ? 'Đang tải…'
                  : `${upcomingFallback ? upcomingFallback.length : displayed.length} sự kiện`}
              </Badge>
              <button
                className="event-history-link"
                type="button"
                onClick={() => update({ status: status === 'past' ? null : 'past' })}
              >
                {status === 'past' ? 'Xem tất cả' : 'Xem lịch sử'}
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            <p
              className={`api-calendar-status${!loadingMonth && !monthEvents.isFetching && !selectedDay ? ' sr-only' : ''}`}
              role="status"
            >
              {loadingMonth
                ? `Đang tải lịch tháng ${month}/${year}…`
                : monthEvents.isFetching
                  ? 'Đang cập nhật lịch sự kiện…'
                  : selectedDay
                    ? `Đang xem sự kiện ngày ${calendarDayLabel(selectedDay)}.`
                    : `Đã tải ${displayed.length} sự kiện trong tháng.`}
            </p>
            {selectedDay && (
              <button
                type="button"
                className="button button-ghost api-calendar-clear"
                onClick={() => setDaySelection(null)}
              >
                Xem cả tháng
              </button>
            )}
            {loadingMonth ? (
              <WorkspaceSkeleton rows={3} label="Đang tải sự kiện…" />
            ) : displayed.length ? (
              <div className="event-cards">
                {displayed.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    owner={access.canEdit(event.branchId)}
                    warm={warm}
                    now={now}
                    location={
                      event.locationId ? locations.data?.byId.get(event.locationId) : undefined
                    }
                    memberName={memberName(event)}
                  />
                ))}
              </div>
            ) : upcomingFallback ? (
              <>
                <div className="api-upcoming-fallback-banner">
                  <span>
                    Tháng {month}/{year} chưa có sự kiện — đang hiển thị các sự kiện sắp tới của
                    dòng họ.
                  </span>
                  {nextUpcomingDate && (
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() =>
                        update({
                          month: `${String(nextUpcomingDate.year).padStart(4, '0')}-${pad(nextUpcomingDate.month)}`,
                        })
                      }
                    >
                      Mở tháng {nextUpcomingDate.month}/{nextUpcomingDate.year}
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div className="event-cards">
                  {upcomingFallback.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      owner={access.canEdit(event.branchId)}
                      warm={warm}
                      now={now}
                      location={
                        event.locationId ? locations.data?.byId.get(event.locationId) : undefined
                      }
                      memberName={memberName(event)}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div className="card">
                <EmptyState
                  title="Chưa có sự kiện phù hợp"
                  description={
                    !search && type === 'all' && status === 'all' && (upcoming.data ?? 0) > 0
                      ? `Tháng ${month}/${year} chưa có sự kiện, nhưng dòng họ có ${upcoming.data} sự kiện sắp tới ở các tháng sau.`
                      : owner
                        ? 'Thử đổi tháng, điều chỉnh bộ lọc hoặc tạo sự kiện mới cho dòng họ.'
                        : 'Thử đổi tháng hoặc điều chỉnh bộ lọc để xem thêm những dịp sum họp.'
                  }
                  action={
                    <div className="inline-actions">
                      {!search &&
                        type === 'all' &&
                        status === 'all' &&
                        (upcoming.data ?? 0) > 0 && (
                          <button
                            type="button"
                            className="button button-secondary"
                            onClick={() => changeMonth(1)}
                          >
                            Xem tháng sau
                            <ChevronRight size={17} aria-hidden="true" />
                          </button>
                        )}
                      {access.canCreate ? (
                        // V6-10: one strong "Tạo sự kiện" per screen; the heading has it.
                        <Link className="button button-secondary" to="/events/new">
                          <Plus size={17} aria-hidden="true" />
                          Tạo sự kiện
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => {
                            resetFilters();
                            update({ month: null });
                          }}
                        >
                          Về tháng hiện tại
                        </button>
                      )}
                    </div>
                  }
                />
              </div>
            )}
            {!loadingMonth && monthEvents.data && !monthEvents.data.last && (
              <p className="muted">
                Tháng này có rất nhiều sự kiện; đang hiển thị 100 sự kiện đầu tiên.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
