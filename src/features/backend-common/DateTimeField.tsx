import { useState, type FocusEvent, type ReactNode } from 'react';
import { GenealogyDateField } from '@/features/backend-members/GenealogyDateField';
import { emptyDateDraft } from '@/features/backend-members/date-draft';
import '@/features/backend-members/api-members.css';
import { dayOf, partsOf, splitDateTime, timeOptions, type DayParts } from './date-time-parts';

type Common = {
  /** Shown above the boxes; each box is named after it (“…: ngày”, “…: giờ”). */
  label: string;
  /** Id of the first box, for a label or a form's “Đến lỗi đầu tiên”. */
  id?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
};

/**
 * Keeps what is being typed while the form holds only finished values: a value from outside
 * (a reset, a loaded record) replaces the boxes; the form echoing our own value leaves them.
 */
function useTyped<T>(value: string, read: (value: string) => T) {
  const [state, setState] = useState(() => ({ seen: value, typed: read(value) }));
  if (state.seen !== value) setState({ seen: value, typed: read(value) });
  const typed = state.seen === value ? state.typed : read(value);
  return [typed, (seen: string, next: T) => setState({ seen, typed: next })] as const;
}

/**
 * A day as dd/mm/yyyy in three boxes (the member form's GenealogyDateField), for a `yyyy-MM-dd`
 * value. The form receives '' until the three boxes make a real date, as with the browser's date
 * box; a half-typed or impossible date says so under the boxes.
 */
export function DayField({
  label,
  value,
  onChange,
  id,
  invalid,
  describedBy,
  disabled,
  min,
  max,
  onIncomplete,
  children,
}: Common & {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  onIncomplete?: (incomplete: boolean, day: string) => void;
  /** More on the same line (the time, in DateTimeField). */
  children?: ReactNode;
}) {
  const [parts, keep] = useTyped<DayParts>(value, partsOf);
  const [left, setLeft] = useState(false);
  const day = dayOf(parts);
  const complete = Boolean(parts.day && parts.month && parts.year.length === 4);
  const displayDay = (iso: string) => iso.split('-').reverse().join('/');
  let problem: string | undefined;
  if (day && min && day < min) problem = `Chọn ngày từ ${displayDay(min)} trở đi.`;
  else if (day && max && day > max) problem = `Chọn ngày đến ${displayDay(max)}.`;
  else if (day === null && (left || complete))
    problem = complete
      ? 'Ngày này không có trên lịch.'
      : 'Nhập đủ ngày, tháng và năm (dd/mm/yyyy).';
  return (
    <div
      className="api-day-field"
      onFocus={() => setLeft(false)}
      onBlur={(event: FocusEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLeft(true);
      }}
    >
      <GenealogyDateField
        kind="day"
        compact
        label={label}
        inputId={id}
        invalid={invalid}
        describedBy={describedBy}
        disabled={disabled}
        error={problem}
        value={{ ...emptyDateDraft('SOLAR'), ...parts }}
        onChange={(draft) => {
          const next = { day: draft.day, month: draft.month, year: draft.year };
          const finished = dayOf(next) ?? '';
          keep(finished, next);
          if (finished !== value) onChange(finished);
          onIncomplete?.(!finished && Boolean(next.day || next.month || next.year), finished);
        }}
      >
        {children}
      </GenealogyDateField>
    </div>
  );
}

/** 24-hour time in 15-minute steps for an `HH:mm` value; a stored 13:47 stays as it is. */
export function TimeSelect({
  value,
  onChange,
  label,
  id,
  invalid,
  describedBy,
  disabled,
  empty = 'Chọn giờ',
}: Omit<Common, 'label'> & {
  value: string;
  onChange: (value: string) => void;
  /** Needed when no <label> wraps the list. */
  label?: string;
  /** The first choice, which leaves the time out. */
  empty?: string;
}) {
  return (
    <select
      id={id}
      className="select api-time-select"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{empty}</option>
      {timeOptions(value).map((time) => (
        <option key={time} value={time}>
          {time.slice(0, 5)}
        </option>
      ))}
    </select>
  );
}

/**
 * Day (dd/mm/yyyy) and time (24 giờ) on one line, in place of the browser's datetime-local box:
 * same `yyyy-MM-ddTHH:mm` value, Việt Nam wall-clock time, '' until both are given.
 */
export function DateTimeField({
  value,
  onChange,
  exactTime,
  onIncomplete,
  ...common
}: Common & {
  value: string;
  onChange: (value: string) => void;
  exactTime?: boolean;
  onIncomplete?: (incomplete: boolean) => void;
}) {
  const [picked, keep] = useTyped(value, splitDateTime);
  const [dayIncomplete, setDayIncomplete] = useState(false);
  const name = common.label.replace(/\s*\*$/, '');
  const emit = (date: string, time: string, incompleteDay = dayIncomplete) => {
    const next = date && time ? `${date}T${time}` : '';
    keep(next, { date, time });
    onIncomplete?.(!next && Boolean(date || time || incompleteDay));
    if (next !== value) onChange(next);
  };
  return (
    <DayField
      {...common}
      value={picked.date}
      onChange={(date) => emit(date, picked.time, false)}
      onIncomplete={(incomplete, date) => {
        setDayIncomplete(incomplete);
        onIncomplete?.(incomplete || Boolean(date) !== Boolean(picked.time));
      }}
    >
      {exactTime ? (
        <input
          type="time"
          step={1}
          className="input"
          aria-label={`${name}: giờ`}
          value={picked.time}
          disabled={common.disabled}
          aria-describedby={common.describedBy}
          onChange={(event) => emit(picked.date, event.target.value)}
        />
      ) : (
        <TimeSelect
          label={`${name}: giờ`}
          value={picked.time}
          invalid={common.invalid}
          describedBy={common.describedBy}
          disabled={common.disabled}
          onChange={(time) => emit(picked.date, time)}
        />
      )}
    </DayField>
  );
}
