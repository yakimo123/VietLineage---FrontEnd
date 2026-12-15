import { formatServerDateTime } from '@/features/backend-clan/model';
import type { ServerClock } from '@/shared/lib/vietnam-time';
import type { Campaign } from '@/features/backend-donations/model';
import { vietnamWallClock, type ServerEvent } from '@/features/backend-events/model';
import { eventOver, settleFrom, type Plan } from './model';

export type TimelineStepState = 'done' | 'current' | 'upcoming' | 'cancelled';

export type TimelineStep = {
  id: 'plan' | 'fundraising' | 'preparation' | 'event' | 'settlement';
  title: string;
  state: TimelineStepState;
  windowLabel: string;
  detail: string;
};

export type EventTimelineModel = {
  steps: TimelineStep[];
  /** Active fundraising deadline from linked campaigns, when the server provides one. */
  fundraisingDeadlineLabel: string | null;
  fundraisingOverdue: boolean;
  /** True when fundraising is open without any scheduled close date on linked campaigns. */
  missingAutoCloseDate: boolean;
};

/** Format ISO / Vietnam wall-clock timestamp as concise `dd/MM/yyyy` (or `dd/MM`). */
function shortDate(
  raw: string | null | undefined,
  source: ServerClock,
  withYear = true,
): string | null {
  const date = formatServerDateTime(raw, source)?.split(' · ')[0] ?? null;
  return withYear ? date : (date?.slice(0, 5) ?? null);
}

/** Extract `HH:mm` from a `YYYY-MM-DDTHH:mm...` local wall clock. */
function localClock(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /T(\d{2}:\d{2})/.exec(raw);
  return match ? match[1]! : null;
}

/** Format `YYYY-MM-DDTHH:mm...` local wall clock as `dd/MM/yyyy`. */
function localDate(raw: string | null | undefined, withYear = true): string | null {
  if (!raw) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return shortDate(raw, 'vietnam', withYear);
  const [, year, month, day] = match;
  return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
}

function formatEventWindow(event: ServerEvent): string {
  if (!event.startTime) return 'Chưa ấn định ngày';
  const startDay = localDate(event.startTime, true);
  const startClock = localClock(event.startTime);
  if (!event.endTime) {
    return startClock ? `${startDay} · ${startClock}` : (startDay ?? 'Chưa ấn định ngày');
  }
  const sameDay = event.startTime.slice(0, 10) === event.endTime.slice(0, 10);
  const endClock = localClock(event.endTime);
  if (sameDay) {
    return startClock && endClock
      ? `${startDay} · ${startClock}–${endClock}`
      : (startDay ?? 'Chưa ấn định ngày');
  }
  const startShort = localDate(event.startTime, false);
  const endDay = localDate(event.endTime, true);
  return `${startShort} – ${endDay}`;
}

/** Pick earliest open/start and latest close deadline across linked campaigns. */
function campaignWindow(campaigns: Campaign[]) {
  const usable = campaigns.filter((c) => c.status !== 'CANCELLED');
  if (!usable.length) return { starts: null, closes: null, anyOpen: false, allClosed: false };
  const starts =
    usable
      .map((c) => c.openedAt ?? c.opensAt)
      .filter((v): v is string => Boolean(v))
      .sort()[0] ?? null;
  const closes =
    usable
      .map((c) => c.closesAt)
      .filter((v): v is string => Boolean(v))
      .sort()
      .at(-1) ?? null;
  const anyOpen = usable.some((c) => c.status === 'OPEN');
  const allClosed = usable.every((c) => c.status === 'CLOSED');
  return { starts, closes, anyOpen, allClosed };
}

/** Normalize a campaign timestamp (server UTC or local wall-clock) to Vietnam wall-clock comparable string. */
function comparableVietnamTime(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) && !/[zZ]|[+-]\d{2}:\d{2}$/.test(raw)) {
    return raw.slice(0, 19);
  }
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? vietnamWallClock(new Date(ms)) : null;
}

/**
 * Derive a 5-stage lifecycle timeline strictly from real server facts (event schedule,
 * finance plan state/items, and linked donation campaign windows). Never invents dates.
 */
export function buildEventTimeline(
  event: ServerEvent,
  plan?: Plan | null,
  campaigns: Campaign[] = [],
  now = vietnamWallClock(new Date()),
): EventTimelineModel {
  const cancelled = event.status === 'CANCELLED';
  const endBoundary = settleFrom(event);
  const ended = eventOver(endBoundary, now);
  const started = Boolean(event.startTime && now >= event.startTime.slice(0, 19));
  const cWindow = campaignWindow(campaigns);

  // 1. Lập kế hoạch & dự toán
  let planStepState: TimelineStepState;
  let planWindowLabel: string;
  let planDetail: string;
  if (cancelled) {
    planStepState = plan && plan.state !== 'DRAFT' ? 'done' : 'cancelled';
    planWindowLabel =
      shortDate(plan?.approvedAt, 'vietnam') ?? shortDate(event.createdAt, 'utc') ?? 'Đã hủy';
    planDetail = plan ? 'Đã lưu kế hoạch' : 'Sự kiện đã hủy';
  } else if (plan && plan.state !== 'DRAFT') {
    planStepState = 'done';
    planWindowLabel = shortDate(plan.approvedAt, 'vietnam') ?? 'Đã duyệt';
    planDetail = `${plan.items.length} hạng mục đã duyệt`;
  } else if (plan?.state === 'DRAFT') {
    planStepState = 'current';
    planWindowLabel = 'Bản nháp';
    planDetail = `${plan.items.length} hạng mục chờ duyệt`;
  } else {
    planStepState = 'current';
    const createdDay = shortDate(event.createdAt, 'utc');
    planWindowLabel = createdDay ? `Tạo ${createdDay}` : 'Chưa lập';
    planDetail = 'Lập & duyệt dự toán';
  }

  // 2. Kêu gọi quyên góp
  const startDay = shortDate(cWindow.starts, 'vietnam', false);
  const closesAt =
    plan?.effectiveCollectionClosesAt === undefined
      ? cWindow.closes
      : plan.effectiveCollectionClosesAt;
  const closeDay = shortDate(closesAt, 'vietnam');
  const closeFull = formatServerDateTime(closesAt, 'vietnam');
  const closeComparable = comparableVietnamTime(closesAt);
  const fundraisingOverdue = Boolean(
    !cancelled &&
    closeComparable &&
    now >= closeComparable &&
    (cWindow.anyOpen || plan?.state === 'FUNDRAISING'),
  );
  let fundraisingState: TimelineStepState;
  let fundraisingWindowLabel: string;
  let fundraisingDetail: string;
  if (cancelled) {
    fundraisingState = 'cancelled';
    fundraisingWindowLabel = 'Đã dừng';
    fundraisingDetail = 'Sự kiện đã hủy';
  } else if (plan?.state === 'CLOSED' || plan?.state === 'SETTLED') {
    fundraisingState = 'done';
    fundraisingWindowLabel =
      startDay && closeDay
        ? `${startDay} – ${closeDay}`
        : closeDay
          ? `Đến ${closeDay}`
          : 'Đã đóng thu';
    fundraisingDetail = 'Đã kết thúc nhận đóng góp';
  } else if (plan?.state === 'FUNDRAISING' || cWindow.anyOpen) {
    fundraisingState = 'current';
    fundraisingWindowLabel =
      startDay && closeDay
        ? `${startDay} – ${closeDay}`
        : closeDay
          ? `Đến ${closeDay}`
          : startDay
            ? `Từ ${shortDate(cWindow.starts, 'vietnam')}`
            : 'Đang mở thu';
    fundraisingDetail = fundraisingOverdue
      ? 'Đã quá hạn đóng góp'
      : closeFull
        ? `Hạn đóng: ${closeFull}`
        : 'Đang nhận đóng góp';
  } else {
    fundraisingState = 'upcoming';
    fundraisingWindowLabel = startDay && closeDay ? `${startDay} – ${closeDay}` : 'Chờ mở thu';
    fundraisingDetail = plan?.state === 'APPROVED' ? 'Sẵn sàng mở thu' : 'Mở sau khi duyệt dự toán';
  }

  // 3. Chuẩn bị hạng mục
  const totalItems = plan?.items.length ?? 0;
  const doneItems = plan?.items.filter((item) => item.workState === 'DONE').length ?? 0;
  const inProgressItems =
    plan?.items.filter((item) => item.workState === 'IN_PROGRESS').length ?? 0;
  let prepState: TimelineStepState;
  let prepWindowLabel: string;
  let prepDetail: string;
  if (cancelled) {
    prepState = 'cancelled';
    prepWindowLabel = 'Đã hủy';
    prepDetail = totalItems ? `Xong ${doneItems}/${totalItems} hạng mục` : 'Sự kiện đã hủy';
  } else if (totalItems > 0 && doneItems === totalItems) {
    prepState = 'done';
    prepWindowLabel = `Xong ${doneItems}/${totalItems}`;
    prepDetail = 'Hoàn tất mọi hạng mục';
  } else if (plan?.state === 'SETTLED') {
    prepState = 'done';
    prepWindowLabel = totalItems ? `Xong ${doneItems}/${totalItems}` : 'Đã xong';
    prepDetail = 'Đã hoàn tất tổ chức';
  } else if (
    inProgressItems > 0 ||
    doneItems > 0 ||
    (plan && (plan.state === 'APPROVED' || plan.state === 'FUNDRAISING') && !ended)
  ) {
    prepState = 'current';
    prepWindowLabel = totalItems ? `Xong ${doneItems}/${totalItems}` : 'Đang chuẩn bị';
    prepDetail =
      inProgressItems > 0
        ? `${inProgressItems} hạng mục đang làm`
        : event.startTime
          ? `Trước ngày ${localDate(event.startTime, true)}`
          : 'Triển khai các hạng mục';
  } else {
    prepState = 'upcoming';
    prepWindowLabel = totalItems ? `0/${totalItems} hạng mục` : 'Chờ triển khai';
    prepDetail = event.startTime
      ? `Hoàn tất trước ${localDate(event.startTime, true)}`
      : 'Phân công sau khi duyệt';
  }

  // 4. Diễn ra sự kiện
  let eventStepState: TimelineStepState;
  let eventDetail: string;
  if (cancelled) {
    eventStepState = 'cancelled';
    eventDetail = 'Sự kiện đã hủy';
  } else if (ended) {
    eventStepState = 'done';
    eventDetail = 'Sự kiện đã kết thúc';
  } else if (started) {
    eventStepState = 'current';
    eventDetail = 'Đang diễn ra';
  } else {
    eventStepState = 'upcoming';
    eventDetail = event.status === 'DRAFT' ? 'Chưa công bố' : 'Sắp diễn ra';
  }

  // 5. Đóng thu & quyết toán
  let settleState: TimelineStepState;
  let settleWindowLabel: string;
  let settleDetail: string;
  if (cancelled) {
    settleState = 'cancelled';
    settleWindowLabel = 'Đã hủy';
    settleDetail = 'Giữ hồ sơ tra cứu';
  } else if (plan?.state === 'SETTLED') {
    settleState = 'done';
    settleWindowLabel = shortDate(plan.settledAt, 'vietnam') ?? 'Đã quyết toán';
    settleDetail = 'Đã chốt sổ thu chi';
  } else if (plan?.state === 'CLOSED') {
    settleState = 'current';
    settleWindowLabel = 'Đã đóng thu';
    settleDetail = ended ? 'Sẵn sàng quyết toán' : 'Chờ sự kiện kết thúc';
  } else if (ended && plan?.state === 'FUNDRAISING') {
    settleState = 'current';
    settleWindowLabel = 'Chờ đóng thu';
    settleDetail = 'Sự kiện đã xong, cần đóng thu';
  } else {
    settleState = 'upcoming';
    settleWindowLabel = endBoundary ? `Từ ${localDate(endBoundary, true)}` : 'Sau sự kiện';
    settleDetail = 'Đóng thu & chốt báo cáo';
  }

  const missingAutoCloseDate = Boolean(
    !cancelled && (plan?.state === 'FUNDRAISING' || cWindow.anyOpen) && !closesAt,
  );

  return {
    steps: [
      {
        id: 'plan',
        title: '1. Dự toán',
        state: planStepState,
        windowLabel: planWindowLabel,
        detail: planDetail,
      },
      {
        id: 'fundraising',
        title: '2. Kêu gọi quyên góp',
        state: fundraisingState,
        windowLabel: fundraisingWindowLabel,
        detail: fundraisingDetail,
      },
      {
        id: 'preparation',
        title: '3. Chuẩn bị',
        state: prepState,
        windowLabel: prepWindowLabel,
        detail: prepDetail,
      },
      {
        id: 'event',
        title: '4. Diễn ra sự kiện',
        state: eventStepState,
        windowLabel: formatEventWindow(event),
        detail: eventDetail,
      },
      {
        id: 'settlement',
        title: '5. Quyết toán',
        state: settleState,
        windowLabel: settleWindowLabel,
        detail: settleDetail,
      },
    ],
    fundraisingDeadlineLabel: closeFull,
    fundraisingOverdue,
    missingAutoCloseDate,
  };
}
