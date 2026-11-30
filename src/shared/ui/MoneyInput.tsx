import { useId, useLayoutEffect, useRef, useState } from 'react';
import { groupThousands, typeMoney } from '@/shared/lib/money-input';

/**
 * A whole amount (or a count) grouped vi-VN style while typing — 1.500.000 đ — for a form that
 * keeps plain digits ('1500000'). A minus sign stays visible and is refused out loud
 * (“Số tiền phải lớn hơn 0.”); the form then has no amount instead of a silently positive one.
 */
export function MoneyInput({
  value,
  onChange,
  id,
  label,
  maxDigits = 13,
  suffix = 'đ',
  noun = 'Số tiền',
  allowZero = false,
  invalid,
  describedBy,
  error,
  errorId,
  disabled,
  placeholder,
}: {
  /** Plain digits, '' for none. */
  value: string;
  onChange: (digits: string) => void;
  id?: string;
  /** The box's name when no <label> names it alone (a label also holding errors, a table cell). */
  label?: string;
  maxDigits?: number;
  /** Shown after the number; null for a count. */
  suffix?: string | null;
  /** How the refusal of a negative number names the field. */
  noun?: string;
  /** 0 is a valid value (a unit price still unknown). */
  allowZero?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** The form's own message for this field, shown in the same place. */
  error?: string;
  errorId?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  const ownId = useId();
  const messageId = errorId ?? `${ownId}-error`;
  const read = (digits: string) => ({
    seen: digits,
    text: groupThousands(digits),
    negative: false,
  });
  const [typed, setTyped] = useState(() => read(value));
  // A value set by the form (a reset, a loaded record) replaces what was typed.
  if (typed.seen !== value) setTyped(read(value));
  const shown = typed.seen === value ? typed : read(value);
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const box = input.current;
    if (caret.current === null || !box || box !== document.activeElement) return;
    box.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });
  const message = shown.negative
    ? allowZero
      ? `${noun} không được là số âm.`
      : `${noun} phải lớn hơn 0.`
    : error;
  const described = [...new Set([describedBy, message ? messageId : undefined])]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <span className={`money-input${suffix ? ' has-suffix' : ''}`}>
        <input
          ref={input}
          id={id}
          className="input finance-number"
          inputMode="numeric"
          autoComplete="off"
          aria-label={label}
          aria-invalid={invalid || shown.negative || undefined}
          aria-describedby={described || undefined}
          value={shown.text}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => {
            const box = event.target;
            const next = typeMoney(box.value, box.selectionStart ?? box.value.length, maxDigits);
            caret.current = next.caret;
            const digits = next.negative ? '' : next.digits;
            setTyped({ seen: digits, text: next.text, negative: next.negative });
            if (digits !== value) onChange(digits);
          }}
        />
        {suffix && (
          <span className="money-input-suffix" aria-hidden="true">
            {suffix}
          </span>
        )}
      </span>
      {message && (
        <span id={messageId} className="field-error" role={shown.negative ? 'alert' : undefined}>
          {message}
        </span>
      )}
    </>
  );
}
