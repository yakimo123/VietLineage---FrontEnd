import { formatEventLong } from '../model';
import type { RecurrenceInput } from '../recurrence-repository';

export const recurrenceLabels = {
  WEEKLY: 'Theo tuần',
  MONTHLY: 'Theo tháng',
  YEARLY_SOLAR: 'Hằng năm (dương lịch)',
  YEARLY_LUNAR: 'Hằng năm (âm lịch)',
} as const;

export const recurrenceUnits = {
  WEEKLY: 'tuần',
  MONTHLY: 'tháng',
  YEARLY_SOLAR: 'năm',
  YEARLY_LUNAR: 'năm',
} as const;

export function recurrenceCadence(pattern: RecurrenceInput['pattern'], interval: number) {
  const unit = recurrenceUnits[pattern];
  const calendar =
    pattern === 'YEARLY_LUNAR' ? ' âm lịch' : pattern === 'YEARLY_SOLAR' ? ' dương lịch' : '';
  return `Mỗi ${interval === 1 ? '' : interval + ' '}${unit}${calendar}`;
}

export function recurrenceDay(date: string) {
  return formatEventLong(date + 'T00:00:00').split(' · ')[0]!;
}

export function RecurrencePreview({
  slots,
  hasMore,
  stale,
  pending,
}: {
  slots?: { index: number; date: string }[];
  hasMore: boolean;
  stale: boolean;
  pending: boolean;
}) {
  return (
    <section className="recurrence-preview" aria-label="Lịch xem trước">
      <h3>Lịch xem trước</h3>
      {pending ? (
        <p role="status">Đang xem trước lịch…</p>
      ) : stale ? (
        <p className="recurrence-hint" role="status">
          Bạn đã sửa thiết lập, hãy xem trước lại.
        </p>
      ) : slots ? (
        slots.length ? (
          <>
            <p>{slots.length} kỳ dự kiến</p>
            <ol className="recurrence-dates" aria-label="Các ngày dự kiến">
              {slots.map((slot) => {
                const [day, date] = recurrenceDay(slot.date).split(', ');
                return (
                  <li key={slot.index}>
                    <span>{day}</span>
                    <time dateTime={slot.date}>{date}</time>
                  </li>
                );
              })}
            </ol>
            {hasMore && (
              <p>Còn kỳ sau trong khoảng đã chọn. Có thể sinh thêm từ danh sách chuỗi.</p>
            )}
          </>
        ) : (
          <p role="status">Chưa có kỳ nào trong khoảng đã chọn.</p>
        )
      ) : (
        <p>Chọn cách lặp rồi bấm Xem trước lịch để kiểm tra các ngày.</p>
      )}
    </section>
  );
}
