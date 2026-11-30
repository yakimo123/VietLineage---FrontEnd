/** 1500000 → 1.500.000: thousands grouped the vi-VN way. */
export const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export type MoneyTyping = {
  /** Whole đồng (or a count) as plain digits, without leading zeros. */
  digits: string;
  /** What the box shows: the digits grouped, with a typed minus sign kept. */
  text: string;
  /** A minus sign was typed: the amount is refused out loud, never silently turned positive. */
  negative: boolean;
  /** Where the caret goes: after as many digits as were before it. */
  caret: number;
};

/** One keystroke or paste in a money box (V6-7). */
export function typeMoney(raw: string, caretAt: number, maxDigits: number): MoneyTyping {
  const negative = /^\s*[-−–]/.test(raw);
  const digits = raw
    .replace(/\D/g, '')
    .slice(0, maxDigits)
    .replace(/^0+(?=\d)/, '');
  const text = `${negative ? '-' : ''}${groupThousands(digits)}`;
  const before = raw.slice(0, caretAt).replace(/\D/g, '').length;
  let caret = before ? text.length : text.length && negative ? 1 : 0;
  if (before) {
    let seen = 0;
    for (let index = 0; index < text.length; index++)
      if (/\d/.test(text[index]!) && ++seen === before) {
        caret = index + 1;
        break;
      }
  }
  return { digits, text, negative, caret };
}
