import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { intentProps } from '@/shared/lib/intent';
import { MOTION_EASE, motionAllowed } from '@/shared/lib/motion';
import { vietnamWallClock, type ServerEvent } from '../model';
import { coversDay, timeState } from './event-facts';

const pad = (value: number) => String(value).padStart(2, '0');
export const calendarDayLabel = (key: string) => key.split('-').reverse().join('/');

/** Only the incoming, current grid moves. No outgoing copy of private events is retained. */
export function MonthCalendar({
  year,
  month,
  items,
  selectedDay,
  pending,
  onSelectDay,
  onChangeMonth,
  onToday,
  warm,
}: {
  year: number;
  month: number;
  items: ServerEvent[];
  selectedDay: string | null;
  pending: boolean;
  onSelectDay: (key: string) => void;
  onChangeMonth: (offset: number) => void;
  onToday: () => void;
  warm: (eventId: number) => void;
}) {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const today = vietnamWallClock(new Date()).slice(0, 10);
  const monthKey = `${String(year).padStart(4, '0')}-${pad(month)}`;
  const label = `Tháng ${month} năm ${year}`;
  const grid = useRef<HTMLDivElement>(null);
  const previousMonth = useRef(year * 12 + month);
  const active = useRef<Animation | null>(null);
  const [focusDay, setFocusDay] = useState<{ month: string; day: number } | null>(null);
  const tabDay =
    focusDay?.month === monthKey
      ? focusDay.day
      : selectedDay?.startsWith(monthKey)
        ? Number(selectedDay.slice(-2))
        : today.startsWith(monthKey)
          ? Number(today.slice(-2))
          : 1;

  useLayoutEffect(() => {
    const target = grid.current;
    const next = year * 12 + month;
    const direction = Math.sign(next - previousMonth.current);
    previousMonth.current = next;
    active.current?.cancel();
    active.current = null;
    if (!target || !direction || !motionAllowed()) return;
    const animation = target.animate(
      [
        { opacity: 0.65, translate: `${direction * 18}px 0` },
        { opacity: 1, translate: '0px 0' },
      ],
      { duration: 240, easing: MOTION_EASE },
    );
    active.current = animation;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const cancel = () => {
      animation.cancel();
      if (active.current === animation) active.current = null;
    };
    preference.addEventListener('change', cancel);
    animation.onfinish = () => {
      if (active.current === animation) active.current = null;
    };
    return () => {
      preference.removeEventListener('change', cancel);
      cancel();
    };
  }, [year, month]);

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, day: number) => {
    const column = (firstWeekday + day - 1) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -column,
      End: 6 - column,
    };
    const offset = offsets[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const next = Math.max(1, Math.min(daysInMonth, day + offset));
    setFocusDay({ month: monthKey, day: next });
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus();
  };

  return (
    <section
      className="event-calendar card api-month-calendar"
      aria-label={`Lịch ${label.toLocaleLowerCase('vi')}`}
    >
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
            disabled={year === 100 && month === 1}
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
            disabled={year === 9999 && month === 12}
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
      <p className="sr-only">
        Dùng phím mũi tên để chọn vị trí ngày, Enter hoặc phím cách để xem sự kiện trong ngày.
      </p>
      <div className="api-month-frame" aria-busy={pending}>
        <div className="event-calendar-grid api-month-grid" ref={grid}>
          {Array.from({ length: 42 }, (_, index) => {
            const day = index - firstWeekday + 1;
            const inside = day > 0 && day <= daysInMonth;
            const date = new Date(Date.UTC(year, month - 1, day));
            const key = date.toISOString().slice(0, 10);
            const dayEvents = inside ? items.filter((event) => coversDay(event, key)) : [];
            const isToday = inside && key === today;
            return (
              <div
                className={`event-calendar-day ${inside ? '' : 'event-calendar-outside'} ${dayEvents.length ? `event-calendar-has-event ${dayEvents.some((event) => event.type === 'MEMORIAL') ? 'event-calendar-memorial' : ''}` : ''}${selectedDay === key ? ' is-selected-day' : ''}`}
                key={key}
              >
                {inside ? (
                  <button
                    className={`api-calendar-date${isToday ? ' event-calendar-today' : ''}`}
                    type="button"
                    data-day={day}
                    aria-label={`Chọn ngày ${calendarDayLabel(key)}`}
                    aria-pressed={selectedDay === key}
                    tabIndex={day === tabDay ? 0 : -1}
                    onFocus={() => setFocusDay({ month: monthKey, day })}
                    onKeyDown={(event) => moveFocus(event, day)}
                    onClick={() => onSelectDay(key)}
                  >
                    <time dateTime={key} aria-current={isToday ? 'date' : undefined}>
                      {day}
                    </time>
                  </button>
                ) : (
                  <time dateTime={key}>{date.getUTCDate()}</time>
                )}
                {dayEvents.length > 0 && (
                  <span className="event-calendar-day-dot" aria-hidden="true" />
                )}
                {dayEvents.slice(0, 1).map((event) => {
                  const state = event.status === 'CANCELLED' ? 'cancelled' : timeState(event);
                  const startsToday = event.startTime?.slice(0, 10) === key;
                  return (
                    <Link
                      className={`event-calendar-link event-calendar-link-${state}${event.status === 'DRAFT' ? ' is-draft' : ''}`}
                      key={event.id}
                      to={`/events/${event.id}`}
                      {...intentProps(() => warm(event.id))}
                      title={event.status === 'CANCELLED' ? 'Đã hủy · ' + event.name : event.name}
                      aria-label={`${event.status === 'CANCELLED' ? 'Đã hủy · ' : ''}${event.name} · ${calendarDayLabel(key)}${startsToday && event.startTime ? ` · ${event.startTime.slice(11, 16)}` : ''}`}
                    >
                      <strong>
                        {event.status === 'CANCELLED'
                          ? 'Đã hủy'
                          : startsToday && event.startTime
                            ? event.startTime.slice(11, 16)
                            : 'Tiếp diễn'}
                      </strong>
                      <span>{event.name}</span>
                    </Link>
                  );
                })}
                {dayEvents.length > 1 && (
                  <button
                    type="button"
                    className="api-calendar-more"
                    aria-label={`Xem ${dayEvents.length} sự kiện ngày ${calendarDayLabel(key)}`}
                    onClick={() => onSelectDay(key)}
                  >
                    +{dayEvents.length - 1} sự kiện
                  </button>
                )}
              </div>
            );
          })}
        </div>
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
        <span>Chọn ngày để lọc sự kiện</span>
      </div>
    </section>
  );
}
