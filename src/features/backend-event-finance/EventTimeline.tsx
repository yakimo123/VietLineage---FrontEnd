import { AlertCircle, ArrowRight, Ban, CalendarRange, Check, Clock3 } from 'lucide-react';
import type { Campaign } from '@/features/backend-donations/model';
import type { ServerEvent } from '@/features/backend-events/model';
import type { Plan } from './model';
import { buildEventTimeline } from './event-timeline';
import './finance.css';

/**
 * Horizontal lifecycle timeline of one event (Dự toán → Kêu gọi quyên góp → Chuẩn bị → Diễn ra → Quyết toán).
 * Renders purely from real server event/plan/campaign facts without inventing dates.
 */
export function EventTimeline({
  event,
  plan,
  campaigns,
  compact = false,
  onOpenPlan,
}: {
  event: ServerEvent;
  plan?: Plan | null;
  campaigns?: Campaign[];
  compact?: boolean;
  onOpenPlan?: () => void;
}) {
  const model = buildEventTimeline(event, plan, campaigns);
  return (
    <section
      className={`event-timeline${compact ? ' is-compact' : ' card event-detail-section'}`}
      aria-label="Mốc thời gian sự kiện"
    >
      <div className="event-timeline-head">
        <h3>
          <CalendarRange size={19} aria-hidden="true" />
          Mốc thời gian sự kiện
        </h3>
        {onOpenPlan && (
          <button type="button" className="text-link event-timeline-link" onClick={onOpenPlan}>
            {plan ? 'Xem kế hoạch & dự toán' : 'Lập kế hoạch & thu chi'}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      <ol className="event-timeline-track">
        {model.steps.map((step, index) => (
          <li
            key={step.id}
            className={`event-timeline-step is-${step.state}`}
            aria-current={step.state === 'current' ? 'step' : undefined}
          >
            <div className="event-timeline-node-row" aria-hidden="true">
              <span className="event-timeline-node">
                {step.state === 'done' ? (
                  <Check size={14} />
                ) : step.state === 'cancelled' ? (
                  <Ban size={13} />
                ) : step.state === 'current' ? (
                  <Clock3 size={14} />
                ) : (
                  index + 1
                )}
              </span>
              {index < model.steps.length - 1 && <span className="event-timeline-connector" />}
            </div>
            <div className="event-timeline-copy">
              <strong>{step.title}</strong>
              <span className="event-timeline-window">{step.windowLabel}</span>
              <small>{step.detail}</small>
            </div>
          </li>
        ))}
      </ol>
      {model.fundraisingOverdue && model.fundraisingDeadlineLabel && (
        <p className="event-timeline-footnote is-warning" role="status">
          <AlertCircle size={15} aria-hidden="true" />
          Đợt quyên góp đã quá hạn ({model.fundraisingDeadlineLabel}); chủ dòng họ có thể đóng đợt
          và đóng thu tại tab Báo cáo.
        </p>
      )}
      {!model.fundraisingOverdue && model.fundraisingDeadlineLabel && (
        <p className="event-timeline-footnote">
          Hạn kêu gọi quyên góp theo đợt đã gắn: <strong>{model.fundraisingDeadlineLabel}</strong>.
        </p>
      )}
      {model.missingAutoCloseDate && (
        <p className="event-timeline-footnote">
          Đang mở thu chưa ấn định ngày kết thúc đợt quyên góp — có thể đặt hạn kết thúc khi tạo đợt
          ở mục Đóng góp hoặc đóng thu chủ động tại tab Báo cáo.
        </p>
      )}
    </section>
  );
}
