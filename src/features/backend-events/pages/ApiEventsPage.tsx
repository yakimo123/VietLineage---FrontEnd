import { useMemo, useState } from 'react';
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
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { useTreeFacts } from '@/features/backend-members/queries';
import {
  formatEventLong,
  vietnamWallClock,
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
} from './queries';
import { PlacesSheet } from './PlacesSheet';
import '@/features/events/events.css';
import './api-events.css';

type StatusFilter = 'all' | TimeState | 'draft' | 'cancelled';
const pad = (value: number) => String(value).padStart(2, '0');

function parseMonth(value: string | null) {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  if (!match) return currentMonth();
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month } : currentMonth();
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
          {memorial ? 'Tưởng nhớ' : 'Liên quan'}: {memberName}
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
          <Link className="button button-primary" to={`/events/${event.id}/edit`}>
            <Pencil size={16} aria-hidden="true" />
            Chỉnh sửa
          </Link>
        )}
      </div>
    </article>
  );
}

function MonthCalendar({
  year,
  month,
  items,
  onChangeMonth,
  onToday,
  warm,
}: {
  year: number;
  month: number;
  items: ServerEvent[];
  onChangeMonth: (offset: number) => void;
  onToday: () => void;
  warm: (eventId: number) => void;
}) {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const today = vietnamWallClock(new Date()).slice(0, 10);
  const label = `Tháng ${month} năm ${year}`;
  return (
    <section className="event-calendar card" aria-label={`Lịch ${label.toLocaleLowerCase('vi')}`}>
      <div className="event-month-navigation">
        <h2>
          <CalendarDays size={23} aria-hidden="true" />
          {label}
        </h2>
        <div className="inline-actions">
          <button
            className="button button-secondary event-icon-button"
            type="button"
            aria-label="Tháng trước"
            onClick={() => onChangeMonth(-1)}
          >
            <ChevronLeft size={19} />
          </button>
          <button className="button button-secondary" type="button" onClick={onToday}>
            Hôm nay
          </button>
          <button
            className="button button-secondary event-icon-button"
            type="button"
            aria-label="Tháng sau"
            onClick={() => onChangeMonth(1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
      </div>
      <div className="event-weekdays" aria-hidden="true">
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="event-calendar-grid">
        {Array.from({ length: totalCells }, (_, index) => {
          const day = index - firstWeekday + 1;
          const inside = day > 0 && day <= daysInMonth;
          const date = new Date(Date.UTC(year, month - 1, day));
          const key = date.toISOString().slice(0, 10);
          const dayEvents = inside ? items.filter((event) => coversDay(event, key)) : [];
          const isToday = inside && key === today;
          return (
            <div
              className={`event-calendar-day ${inside ? '' : 'event-calendar-outside'} ${dayEvents.length ? `event-calendar-has-event ${dayEvents.some((event) => event.type === 'MEMORIAL') ? 'event-calendar-memorial' : ''}` : ''}`}
              key={index}
            >
              <time
                dateTime={key}
                className={isToday ? 'event-calendar-today' : ''}
                aria-current={isToday ? 'date' : undefined}
              >
                {date.getUTCDate()}
              </time>
              {dayEvents.length > 0 && (
                <span className="event-calendar-day-dot" aria-hidden="true" />
              )}
              {dayEvents.map((event) => {
                const state = event.status === 'CANCELLED' ? 'cancelled' : timeState(event);
                const startsToday = event.startTime?.slice(0, 10) === key;
                return (
                  <Link
                    className={`event-calendar-link event-calendar-link-${state}${event.status === 'DRAFT' ? ' is-draft' : ''}`}
                    key={event.id}
                    to={`/events/${event.id}`}
                    {...intentProps(() => warm(event.id))}
                    title={event.name}
                    aria-label={`${event.name} · ${pad(date.getUTCDate())}/${pad(month)}/${year}${startsToday && event.startTime ? ` · ${event.startTime.slice(11, 16)}` : ''}`}
                  >
                    <strong>
                      {startsToday && event.startTime ? event.startTime.slice(11, 16) : 'Tiếp diễn'}
                    </strong>
                    <span>{event.name}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="event-calendar-legend">
        <span>
          <i className="event-legend-dot event-legend-memorial" />
          Ngày giỗ
        </span>
        <span>
          <i className="event-legend-dot" />
          Hoạt động dòng họ
        </span>
        <span>Chọn sự kiện để xem chi tiết</span>
      </div>
    </section>
  );
}

export function ApiEventsPage() {
  const { clan, clanId, isOwner, tree } = useActiveClan();
  const warm = useEventIntent(clanId);
  const owner = isOwner === true;
  const [params, setParams] = useSearchParams();
  const { year, month } = parseMonth(params.get('month'));
  const view = params.get('view') === 'list' ? 'list' : 'calendar';
  const viewGlide = useGlide<HTMLDivElement>(view);
  const type = (params.get('type') ?? 'all') as EventType | 'all';
  const status = (params.get('status') ?? 'all') as StatusFilter;
  const [search, setSearch] = useState('');
  const [placesOpen, setPlacesOpen] = useState(false);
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
  const memorials = useEventCount(clanId, 'memorials', {
    status: 'PUBLISHED',
    type: 'MEMORIAL',
    from: now,
    to: yearLater,
  });
  const drafts = useEventCount(clanId, 'drafts', { status: 'DRAFT' }, owner);
  const past = useEventCount(
    clanId,
    'past',
    { status: 'PUBLISHED', from: '1900-01-01T00:00:00', to: now },
    !owner,
  );
  const filtered = useMemo(() => {
    const words = foldVietnamese(search).split(/\s+/).filter(Boolean);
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
  }, [monthEvents.data, status, search, locations.data, now]);
  const changeMonth = (offset: number) => {
    const total = year * 12 + (month - 1) + offset;
    update({ month: `${Math.floor(total / 12)}-${pad((total % 12) + 1)}` });
  };
  const resetFilters = () => {
    setSearch('');
    update({ type: null, status: null });
  };
  const memberName = (event: ServerEvent) =>
    event.relatedMemberId ? people.facts?.byId.get(event.relatedMemberId)?.fullName : undefined;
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
    <div className="events-page">
      <header className="events-page-header">
        <div>
          <h1>Sự kiện dòng họ</h1>
          <p>Ngày giỗ, cuộc họp, hoạt động khuyến học và các dịp sum họp của dòng họ.</p>
        </div>
        <div className="events-header-actions">
          <span className="event-scope-pill">
            <Users size={14} aria-hidden="true" />
            Phạm vi: {clan.name}
          </span>
          {owner && (
            <div className="events-header-buttons">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setPlacesOpen(true)}
              >
                <MapPin size={18} aria-hidden="true" />
                Địa điểm
              </button>
              <Link className="button button-primary" to="/events/new">
                <Plus size={19} aria-hidden="true" />
                Tạo sự kiện
              </Link>
            </div>
          )}
        </div>
      </header>
      {placesOpen && owner && <PlacesSheet onClose={() => setPlacesOpen(false)} />}
      <div className="event-metrics">
        <div className="card event-metric">
          <div className="event-metric-label">
            <span>Sự kiện sắp tới</span>
            <CalendarDays aria-hidden="true" />
          </div>
          <div className="event-metric-value">
            <strong>{count(upcoming.data, upcoming.isPending)}</strong>
            <small>Đã công bố, chưa kết thúc</small>
          </div>
        </div>
        <div className="card event-metric">
          <div className="event-metric-label event-metric-gold">
            <span>Ngày giỗ sắp tới</span>
            <Flame aria-hidden="true" />
          </div>
          <div className="event-metric-value">
            <strong>{count(memorials.data, memorials.isPending)}</strong>
            <small>Trong 12 tháng tới</small>
          </div>
        </div>
        <div className="card event-metric">
          <div className="event-metric-label">
            <span>Trong tháng đang xem</span>
            <LayoutList aria-hidden="true" />
          </div>
          <div className="event-metric-value">
            <strong>
              {count(
                monthEvents.data?.content.filter((event) => event.status !== 'CANCELLED').length,
                monthEvents.isPending,
              )}
            </strong>
            <small>
              Tháng {month}/{year}
            </small>
          </div>
        </div>
        <div className="card event-metric">
          <div className="event-metric-label">
            <span>{owner ? 'Bản nháp chờ công bố' : 'Sự kiện đã diễn ra'}</span>
            {owner ? <FileClock aria-hidden="true" /> : <CalendarCheck2 aria-hidden="true" />}
          </div>
          <div className="event-metric-value">
            <strong>
              {owner ? count(drafts.data, drafts.isPending) : count(past.data, past.isPending)}
            </strong>
            <small>{owner ? 'Thành viên chưa thấy' : 'Trong lịch dòng họ'}</small>
          </div>
        </div>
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
              onClick={() => update({ view: 'list' })}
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
            onChange={(event) => update({ type: event.target.value })}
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
            onChange={(event) => update({ status: event.target.value })}
          >
            <option value="all">Trạng thái: Tất cả</option>
            <option value="upcoming">Sắp diễn ra</option>
            <option value="ongoing">Đang diễn ra</option>
            <option value="past">Đã kết thúc</option>
            <option value="cancelled">Đã hủy</option>
            {owner && <option value="draft">Bản nháp</option>}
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
              onChangeMonth={changeMonth}
              onToday={() => update({ month: null })}
            />
          )}
          <section
            className="event-results"
            aria-label="Sự kiện phù hợp"
            aria-busy={monthEvents.isFetching}
          >
            <div className="event-results-heading">
              <h2>{heading}</h2>
              <Badge>{filtered.length} sự kiện</Badge>
              <button
                className="event-history-link"
                type="button"
                onClick={() => update({ status: status === 'past' ? null : 'past' })}
              >
                {status === 'past' ? 'Xem tất cả' : 'Xem lịch sử'}
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            {monthEvents.isPending ? (
              <WorkspaceSkeleton rows={3} label="Đang tải sự kiện…" />
            ) : filtered.length ? (
              <div className="event-cards">
                {filtered.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    owner={owner}
                    warm={warm}
                    now={now}
                    location={
                      event.locationId ? locations.data?.byId.get(event.locationId) : undefined
                    }
                    memberName={memberName(event)}
                  />
                ))}
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  title="Chưa có sự kiện phù hợp"
                  description={
                    owner
                      ? 'Thử đổi tháng, điều chỉnh bộ lọc hoặc tạo sự kiện mới cho dòng họ.'
                      : 'Thử đổi tháng hoặc điều chỉnh bộ lọc để xem thêm những dịp sum họp.'
                  }
                  action={
                    owner ? (
                      <Link className="button button-primary" to="/events/new">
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
                    )
                  }
                />
              </div>
            )}
            {monthEvents.data && !monthEvents.data.last && (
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
