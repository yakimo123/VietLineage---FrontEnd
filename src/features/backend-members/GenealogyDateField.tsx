import { useId, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { useGlide } from '@/shared/lib/glide';
import { describeDate, emptyDateDraft, type DateDraft } from './date-draft';

/**
 * A family-book date: pick dương/âm lịch and fill only what is known. “Ngày giỗ” is a yearly
 * date, so it asks for day and month only and starts on the lunar calendar. `day` (compact only)
 * is a plain dương lịch day in dd/mm/yyyy, for events and money (see DateTimeField).
 */
export function GenealogyDateField({
  label,
  value,
  onChange,
  kind = 'date',
  disabled,
  error,
  compact = false,
  inputId,
  invalid,
  describedBy,
  children,
}: {
  label: string;
  value: DateDraft;
  onChange: (value: DateDraft) => void;
  kind?: 'date' | 'anniversary' | 'day';
  disabled?: boolean;
  error?: string;
  /** One line of day / month / year and the calendar, for the quick boxes on the tree. */
  compact?: boolean;
  /** Compact only: the day box's id, so a form can bring its first error into view. */
  inputId?: string;
  invalid?: boolean;
  describedBy?: string;
  /** Compact only: more on the same line, such as the time beside a day. */
  children?: ReactNode;
}) {
  const id = useId();
  const set = (patch: Partial<DateDraft>) => onChange({ ...value, ...patch });
  const errorId = error ? `${id}-error` : undefined;
  const calendarGlide = useGlide<HTMLDivElement>(value.calendar);
  if (value.keep)
    return (
      <fieldset className="api-date-field" disabled={disabled}>
        <legend>{label}</legend>
        <div className="api-date-kept">
          <span>{describeDate(value.keep) || 'Đã ghi theo nguồn'}</span>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => onChange(emptyDateDraft(kind === 'anniversary' ? 'LUNAR' : 'SOLAR'))}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Nhập lại
          </button>
        </div>
        <small>Giữ nguyên cách ghi hiện có nếu không nhập lại.</small>
      </fieldset>
    );
  const digits = (text: string, length: number) => text.replace(/\D/g, '').slice(0, length);
  // Before/after a year only exist on the solar calendar; a leap month only on the lunar one.
  const setCalendar = (calendar: DateDraft['calendar']) =>
    set({
      calendar,
      leapMonth: calendar === 'LUNAR' && value.leapMonth,
      qualifier:
        calendar === 'LUNAR' && (value.qualifier === 'BEFORE' || value.qualifier === 'AFTER')
          ? 'EXACT'
          : value.qualifier,
    });
  if (compact) {
    // The boxes are named after the field, without the “required” star.
    const name = label.replace(/\s*\*$/, '');
    const box = {
      className: 'input',
      inputMode: 'numeric' as const,
      'aria-invalid': invalid || Boolean(error) || undefined,
      'aria-describedby': [describedBy, errorId].filter(Boolean).join(' ') || undefined,
    };
    return (
      <fieldset
        className={`api-date-field is-compact${kind === 'day' ? ' is-day' : ''}${
          error ? ' has-error' : ''
        }`}
        disabled={disabled}
        aria-describedby={errorId}
      >
        <legend>{label}</legend>
        <div className="api-date-compact">
          <input
            {...box}
            id={inputId}
            placeholder={kind === 'day' ? 'dd' : 'Ngày'}
            aria-label={`${name}: ngày`}
            value={value.day}
            onChange={(event) => set({ day: digits(event.target.value, 2) })}
          />
          <input
            {...box}
            placeholder={kind === 'day' ? 'mm' : 'Tháng'}
            aria-label={`${name}: tháng`}
            value={value.month}
            onChange={(event) => set({ month: digits(event.target.value, 2) })}
          />
          {kind !== 'anniversary' && (
            <input
              {...box}
              className="input is-year"
              placeholder={kind === 'day' ? 'yyyy' : 'Năm'}
              aria-label={`${name}: năm`}
              value={value.year}
              onChange={(event) => set({ year: digits(event.target.value, 4) })}
            />
          )}
          {kind !== 'day' && (
            <select
              className="select"
              aria-label={`${name}: loại lịch`}
              value={value.calendar}
              onChange={(event) => setCalendar(event.target.value as DateDraft['calendar'])}
            >
              <option value="SOLAR">Dương lịch</option>
              <option value="LUNAR">Âm lịch</option>
            </select>
          )}
          {children}
        </div>
        {error && (
          <span className="field-error" id={errorId} role="alert">
            {error}
          </span>
        )}
      </fieldset>
    );
  }
  return (
    <fieldset
      className={`api-date-field${error ? ' has-error' : ''}`}
      disabled={disabled}
      aria-describedby={errorId}
    >
      <legend>{label}</legend>
      <div className="api-date-row">
        <div
          ref={calendarGlide.ref}
          className="api-segmented"
          role="radiogroup"
          aria-label={`${label}: loại lịch`}
        >
          {(['SOLAR', 'LUNAR'] as const).map((calendar) => (
            <button
              key={calendar}
              type="button"
              role="radio"
              aria-checked={value.calendar === calendar}
              onClick={() => setCalendar(calendar)}
            >
              {calendar === 'SOLAR' ? 'Dương lịch' : 'Âm lịch'}
            </button>
          ))}
          {calendarGlide.pill}
        </div>
        <div className="api-date-parts">
          <label>
            <span>Ngày</span>
            <input
              className="input"
              inputMode="numeric"
              placeholder="dd"
              aria-label={`${label}: ngày`}
              value={value.day}
              onChange={(event) => set({ day: digits(event.target.value, 2) })}
            />
          </label>
          <span aria-hidden="true">/</span>
          <label>
            <span>Tháng</span>
            <input
              className="input"
              inputMode="numeric"
              placeholder="mm"
              aria-label={`${label}: tháng`}
              value={value.month}
              onChange={(event) => set({ month: digits(event.target.value, 2) })}
            />
          </label>
          {kind === 'date' && (
            <>
              <span aria-hidden="true">/</span>
              <label className="is-year">
                <span>Năm</span>
                <input
                  className="input"
                  inputMode="numeric"
                  placeholder="yyyy"
                  aria-label={`${label}: năm`}
                  value={value.year}
                  onChange={(event) => set({ year: digits(event.target.value, 4) })}
                />
              </label>
            </>
          )}
        </div>
        {kind === 'date' && (
          <label className="api-date-qualifier">
            <span>Mức chắc chắn</span>
            <select
              className="select"
              aria-label={`${label}: mức chắc chắn`}
              value={value.qualifier}
              onChange={(event) => set({ qualifier: event.target.value as DateDraft['qualifier'] })}
            >
              <option value="EXACT">Chính xác</option>
              <option value="APPROXIMATE">Khoảng (ước chừng)</option>
              <option value="BEFORE" disabled={value.calendar !== 'SOLAR'}>
                Trước năm này
              </option>
              <option value="AFTER" disabled={value.calendar !== 'SOLAR'}>
                Sau năm này
              </option>
            </select>
          </label>
        )}
      </div>
      <div className="api-date-extra">
        {value.calendar === 'LUNAR' && (
          <label className="api-inline-check">
            <input
              type="checkbox"
              checked={value.leapMonth}
              onChange={(event) => set({ leapMonth: event.target.checked })}
            />
            Tháng nhuận
          </label>
        )}
        <label className="api-date-note">
          <span>Ghi theo nguồn</span>
          <input
            className="input"
            maxLength={500}
            placeholder={kind === 'anniversary' ? 'Ví dụ: Rằm tháng Bảy' : 'Ví dụ: Năm Canh Tý'}
            value={value.note}
            onChange={(event) => set({ note: event.target.value })}
          />
        </label>
      </div>
      {error ? (
        <span className="field-error" id={errorId} role="alert">
          {error}
        </span>
      ) : (
        <small>
          {kind === 'anniversary'
            ? 'Ngày giỗ chỉ cần ngày và tháng, thường theo âm lịch.'
            : 'Chỉ điền phần đã biết, ví dụ chỉ năm. Không tự đổi âm – dương lịch.'}
        </small>
      )}
    </fieldset>
  );
}
