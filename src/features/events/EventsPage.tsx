import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  CalendarCheck2,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Globe2,
  LayoutList,
  MapPin,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { Badge, EmptyState, PageLoading } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { useSession } from '@/features/auth/session';
import { canManageContent } from '@/features/auth/access';
import { eventParticipantId } from './access';
import { readParticipantResponse } from './participants-repository';
import { useEvents } from './repository';
import {
  EVENT_DEMO_MONTH,
  eventDateTime,
  eventStatusLabels,
  filterEvents,
  getEventStatus,
  canRsvp,
  eventOverlapsDay,
  formatEventTime,
} from './event-utils';
import { eventCategories } from './types';
import type { EventCategory, EventStatus, FamilyEvent } from './types';

function EventCard({ event, manager }: { event: FamilyEvent; manager: boolean }) {
  const status = getEventStatus(event);
  const date = eventDateTime(event);
  return (
    <article
      className={`event-card card ${event.category === 'Ngày giỗ' ? 'event-card-memorial' : ''}`}
    >
      <div className="event-card-labels">
        <span
          className={`event-category ${event.category === 'Ngày giỗ' ? 'event-category-gold' : ''}`}
        >
          {event.category}
        </span>
        <span className="event-category">
          {event.visibility === 'private'
            ? 'Người được mời'
            : event.visibility === 'public'
              ? 'Công khai'
              : 'Toàn dòng họ'}
        </span>
        {event.publication === 'draft' && <Badge tone="gold">Bản nháp</Badge>}
        <Badge tone={status === 'past' ? 'neutral' : status === 'ongoing' ? 'gold' : 'green'}>
          {eventStatusLabels[status]}
        </Badge>
      </div>
      <h3>
        <Link to={`/events/${event.id}`}>{event.title}</Link>
      </h3>
      <p className="event-card-time">
        <CalendarDays size={17} aria-hidden="true" />
        <time dateTime={`${event.date}T${event.startTime}`}>
          {date.toLocaleDateString('vi-VN', {
            weekday: 'long',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          })}{' '}
          · {formatEventTime(event)}
          {event.endDate &&
            event.endDate !== event.date &&
            ` · đến ${new Date(`${event.endDate}T12:00:00`).toLocaleDateString('vi-VN')}`}
        </time>
      </p>
      <p>
        <MapPin size={17} aria-hidden="true" />
        {event.location}
      </p>
      <p>
        <Users size={17} aria-hidden="true" />
        Đơn vị tổ chức: {event.organizer ?? 'Ban liên lạc dòng họ'}
      </p>
      <div className="event-card-attendance">
        <strong>{event.attendeeCount} người dự kiến tham dự</strong>
      </div>
      <div className="event-card-footer">
        <Link className="button button-secondary" to={`/events/${event.id}`}>
          Xem chi tiết
        </Link>
        {manager ? (
          <Link className="button button-primary" to={`/events/${event.id}/participants`}>
            <Users size={16} aria-hidden="true" />
            Quản lý người tham dự
          </Link>
        ) : canRsvp(event) ? (
          <Link className="button button-primary" to={`/events/${event.id}#event-rsvp`}>
            <CheckCheck size={16} aria-hidden="true" />
            Phản hồi tham dự
          </Link>
        ) : null}
      </div>
    </article>
  );
}

function MonthCalendar({
  month,
  items,
  onChangeMonth,
  onToday,
}: {
  month: Date;
  items: FamilyEvent[];
  onChangeMonth: (offset: number) => void;
  onToday: () => void;
}) {
  const firstWeekday = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const today = new Date();
  const cells = Array.from({ length: totalCells }, (_, index) => {
    const day = index - firstWeekday + 1;
    const date = new Date(month.getFullYear(), month.getMonth(), day);
    return { day, date, inside: day > 0 && day <= daysInMonth };
  });
  const monthLabel = `Tháng ${month.getMonth() + 1} năm ${month.getFullYear()}`;

  return (
    <section
      className="event-calendar card"
      aria-label={`Lịch ${monthLabel.toLocaleLowerCase('vi')}`}
    >
      <div className="event-month-navigation">
        <h2>
          <CalendarDays size={23} aria-hidden="true" />
          {monthLabel}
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
        {cells.map(({ date, inside }, index) => {
          const dayEvents = inside ? items.filter((event) => eventOverlapsDay(event, date)) : [];
          const isToday = inside && date.toDateString() === today.toDateString();
          return (
            <div
              className={`event-calendar-day ${inside ? '' : 'event-calendar-outside'} ${dayEvents.length ? `event-calendar-has-event ${dayEvents.some((event) => event.category === 'Ngày giỗ') ? 'event-calendar-memorial' : ''}` : ''}`}
              key={index}
            >
              <time
                dateTime={`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`}
                className={isToday ? 'event-calendar-today' : ''}
                aria-current={isToday ? 'date' : undefined}
              >
                {date.getDate()}
              </time>
              {dayEvents.length > 0 && (
                <span className="event-calendar-day-dot" aria-hidden="true" />
              )}
              {dayEvents.map((event) => (
                <Link
                  className={`event-calendar-link event-calendar-link-${getEventStatus(event)}`}
                  key={event.id}
                  to={`/events/${event.id}`}
                  title={`${event.title} · ${event.startTime}`}
                  aria-label={`${event.title} · ${date.toLocaleDateString('vi-VN')} · ${formatEventTime(event)}`}
                >
                  <strong>{event.allDay ? 'Cả ngày' : event.startTime}</strong>
                  <span>{event.category}</span>
                </Link>
              ))}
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

export function EventsPage() {
  const { session } = useSession();
  const manager = canManageContent(session?.user);
  const participantId = eventParticipantId(session?.user);
  const query = useEvents();
  const events = query.data ?? [];
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  const viewGlide = useGlide<HTMLDivElement>(view);
  const [month, setMonth] = useState(EVENT_DEMO_MONTH);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<EventStatus | 'all' | 'draft'>('all');
  const [category, setCategory] = useState<EventCategory | 'all'>('all');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);
  const filtered = filterEvents(
    events,
    {
      month,
      search,
      status: status === 'draft' ? 'all' : status,
      category,
      publication: status === 'draft' ? 'draft' : 'all',
    },
    now,
  );
  const published = events.filter((event) => event.publication !== 'draft');
  const upcoming = published.filter((event) => getEventStatus(event, now) === 'upcoming').length;
  const past = published.filter((event) => getEventStatus(event, now) === 'past').length;
  const unanswered = events.filter(
    (event) => canRsvp(event, now) && !readParticipantResponse(event.id, participantId),
  ).length;

  function resetFilters() {
    setSearch('');
    setStatus('all');
    setCategory('all');
  }
  function changeMonth(offset: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  }

  if (query.isPending) return <PageLoading />;
  if (query.isError)
    return (
      <EmptyState
        title="Không tải được lịch sự kiện"
        description={query.error.message}
        action={
          <button className="button button-primary" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        }
      />
    );

  return (
    <div className="events-page">
      <header className="events-page-header">
        <div>
          <h1>Sự kiện dòng họ</h1>
          <p>Quản lý ngày giỗ, cuộc họp, hoạt động khuyến học và các dịp sum họp của dòng họ.</p>
        </div>
        <div className="events-header-actions">
          <span className="event-scope-pill">
            <Users size={14} aria-hidden="true" />
            Phạm vi: Dòng họ Nguyễn Đình · Toàn dòng họ
          </span>
          {manager && (
            <Link className="button button-primary" to="/events/new">
              <Plus size={19} aria-hidden="true" />
              Tạo sự kiện
            </Link>
          )}
        </div>
      </header>
      <div className="event-metrics">
        <div className="card event-metric">
          <div className="event-metric-label">
            <span>Sự kiện sắp tới</span>
            <CalendarDays aria-hidden="true" />
          </div>
          <div className="event-metric-value">
            <strong>{upcoming}</strong>
            <small>Chưa bắt đầu</small>
          </div>
        </div>
        <div className="card event-metric">
          <div className="event-metric-label event-metric-gold">
            <span>Chờ bạn xác nhận</span>
            <CheckCheck aria-hidden="true" />
          </div>
          <div className="event-metric-value">
            <strong>{unanswered}</strong>
            <small>Sự kiện sắp diễn ra</small>
          </div>
        </div>
        <div className="card event-metric">
          <div className="event-metric-label">
            <span>Sự kiện công khai</span>
            <Globe2 aria-hidden="true" />
          </div>
          <div className="event-metric-value">
            <strong>{published.filter((event) => event.visibility === 'public').length}</strong>
            <small>Phạm vi công khai</small>
          </div>
        </div>
        <div className="card event-metric">
          <div className="event-metric-label">
            <span>Sự kiện đã kết thúc</span>
            <CalendarCheck2 aria-hidden="true" />
          </div>
          <div className="event-metric-value">
            <strong>{past}</strong>
            <small>Trong lịch dòng họ</small>
          </div>
        </div>
      </div>
      <div className="event-toolbar card">
        <div className="event-toolbar-main">
          <div ref={viewGlide.ref} className="event-view-toggle" aria-label="Cách hiển thị sự kiện">
            <button
              type="button"
              aria-pressed={view === 'calendar'}
              onClick={() => setView('calendar')}
            >
              <CalendarDays size={17} aria-hidden="true" />
              Lịch tháng
            </button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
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
            value={category}
            onChange={(event) => setCategory(event.target.value as EventCategory | 'all')}
          >
            <option value="all">Loại sự kiện: Tất cả</option>
            {eventCategories.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Trạng thái sự kiện"
            value={status}
            onChange={(event) => setStatus(event.target.value as EventStatus | 'all' | 'draft')}
          >
            <option value="all">Trạng thái: Tất cả</option>
            <option value="upcoming">Sắp diễn ra</option>
            <option value="ongoing">Đang diễn ra</option>
            <option value="past">Đã kết thúc</option>
            {manager && <option value="draft">Bản nháp</option>}
          </select>
          <button className="button button-ghost" type="button" onClick={resetFilters}>
            Đặt lại bộ lọc
          </button>
        </div>
      </div>
      {view === 'list' && (
        <div className="event-list-month">
          <h2>
            Tháng {month.getMonth() + 1} năm {month.getFullYear()}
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
      <div className={view === 'calendar' ? 'event-calendar-layout' : 'event-list-layout'}>
        {view === 'calendar' && (
          <MonthCalendar
            month={month}
            items={filtered}
            onChangeMonth={changeMonth}
            onToday={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
          />
        )}
        <section className="event-results" aria-label="Sự kiện phù hợp">
          <div className="event-results-heading">
            <h2>
              {status === 'draft'
                ? 'Bản nháp trong tháng'
                : status === 'past'
                  ? 'Sự kiện đã kết thúc'
                  : status === 'upcoming'
                    ? 'Sự kiện sắp diễn ra'
                    : 'Sự kiện trong tháng'}
            </h2>
            <Badge>{filtered.length} sự kiện</Badge>
            <button
              className="event-history-link"
              type="button"
              onClick={() => setStatus(status === 'past' ? 'all' : 'past')}
            >
              {status === 'past' ? 'Xem tất cả' : 'Xem lịch sử'}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          {filtered.length ? (
            <div className="event-cards">
              {filtered.map((event) => (
                <EventCard key={event.id} event={event} manager={manager} />
              ))}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                title="Chưa có sự kiện phù hợp"
                description="Thử đổi tháng hoặc điều chỉnh bộ lọc để xem thêm những dịp sum họp."
                action={
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      resetFilters();
                      setMonth(EVENT_DEMO_MONTH);
                    }}
                  >
                    Xem lịch tháng 10
                  </button>
                }
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
