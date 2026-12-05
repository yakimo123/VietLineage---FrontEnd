/** 1500000 → 1.500.000: thousands grouped the vi-VN way. */
export const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/**
 * Why typed text is not a whole amount: a decimal part other than zero, letters (500k, 2tr,
 * 1e6), separators in no known order (1.500,000), or more digits than the field takes.
 */
export type MoneyProblem = 'fraction' | 'notDigits' | 'malformed' | 'tooLong';

export type MoneyTyping = {
  /** Whole đồng (or a count) as plain digits, without leading zeros; '' when refused. */
  digits: string;
  /** What the box shows: the digits grouped, with a typed minus sign kept; refused text as typed. */
  text: string;
  /** A minus sign was typed: the amount is refused out loud, never silently turned positive. */
  negative: boolean;
  /** Text that is not a whole amount is refused out loud, never guessed at (round 7, P0-3). */
  problem: MoneyProblem | null;
  /** Where the caret goes: after as many digits as were before it. */
  caret: number;
};

const SIGN = /^\s*[-−–]/;
const CURRENCY = /vnđ|vnd|đồng|đ|₫/giu;

/**
 * The whole part and the decimal part ('' for a comma just typed, null for none) of a number.
 * `editing`: characters were only deleted from what the box showed, so its dots still group.
 */
function readNumber(
  body: string,
  editing: boolean,
): { whole: string; decimals: string | null } | MoneyProblem {
  if (/[^\d.,]/.test(body)) return 'notDigits';
  const comma = body.lastIndexOf(',');
  if (comma >= 0) {
    const head = body.slice(0, comma);
    const tail = body.slice(comma + 1);
    // vi-VN: 1.500.000,00, or a decimal comma just typed after the digits.
    if (!head.includes(',') && /\d$/.test(head) && /^\d{0,2}$/.test(tail))
      return { whole: head.replace(/\./g, ''), decimals: tail };
    // en-US: 1,500,000 and 1,500,000.00.
    const english = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(body);
    if (english) return { whole: english[1]!.replace(/,/g, ''), decimals: english[2] ?? null };
    return 'malformed';
  }
  // Pasted 1500000.00, 150.00 or 1.500.000.00: a dot before the last one or two digits starts
  // decimals. While a digit is deleted from 1.500.000 (→ 1.500.00) the dots are still the box's
  // own grouping; a typed dot never stays, so typing alone never makes decimals.
  const decimal = editing ? null : /^(\d+(?:\.\d{3})*)\.(\d{1,2})$/.exec(body);
  if (decimal) return { whole: decimal[1]!.replace(/\./g, ''), decimals: decimal[2]! };
  return { whole: body.replace(/\./g, ''), decimals: null };
}

/**
 * One keystroke or paste in a money box (V6-7; round 7, P0-3). `previous` is what the box showed
 * until now: a change that only deleted characters at the caret edits that amount.
 */
export function typeMoney(
  raw: string,
  caretAt: number,
  maxDigits: number,
  previous = '',
): MoneyTyping {
  const plain = raw.normalize('NFKC');
  const negative = SIGN.test(plain);
  const removed = previous.length - raw.length;
  const editing =
    removed > 0 &&
    previous.slice(0, caretAt) === raw.slice(0, caretAt) &&
    previous.slice(caretAt + removed) === raw.slice(caretAt);
  const read = readNumber(
    plain.replace(SIGN, '').replace(CURRENCY, '').replace(/\s+/g, ''),
    editing,
  );
  const refuse = (problem: MoneyProblem): MoneyTyping => ({
    digits: '',
    text: raw,
    negative,
    problem,
    caret: caretAt,
  });
  if (typeof read === 'string') return refuse(read);
  if (/[1-9]/.test(read.decimals ?? '')) return refuse('fraction');
  const digits = read.whole.replace(/^0+(?=\d)/, '');
  if (digits.length > maxDigits) return refuse('tooLong');
  const decimals = read.decimals === null ? '' : `,${read.decimals}`;
  const text = `${negative ? '-' : ''}${groupThousands(digits)}${decimals}`;
  const before = raw.slice(0, caretAt).normalize('NFKC').replace(/\D/g, '').length;
  let caret = before || caretAt >= raw.length ? text.length : text.length && negative ? 1 : 0;
  if (before && caretAt < raw.length) {
    let seen = 0;
    for (let index = 0; index < text.length; index++)
      if (/\d/.test(text[index]!) && ++seen === before) {
        caret = index + 1;
        break;
      }
  }
  return { digits, text, negative, problem: null, caret };
}

/** What a money box says when it refuses what was typed; null when it takes it. */
export function moneyRefusal(
  typed: Pick<MoneyTyping, 'negative' | 'problem'>,
  field: { noun: string; allowZero: boolean; maxDigits: number; money: boolean },
): string | null {
  const { noun, allowZero, maxDigits, money } = field;
  if (typed.negative) return allowZero ? `${noun} không được là số âm.` : `${noun} phải lớn hơn 0.`;
  if (typed.problem === 'fraction')
    return money ? `${noun} tính theo đồng, không có phần lẻ.` : `${noun} phải là số nguyên.`;
  if (typed.problem === 'notDigits')
    return money
      ? `${noun} chỉ gồm chữ số, ví dụ 1500000 (không viết k, tr hay triệu).`
      : `${noun} chỉ gồm chữ số.`;
  if (typed.problem === 'malformed')
    return money ? `${noun} chưa đúng dạng, ví dụ 1.500.000.` : `${noun} chỉ gồm chữ số.`;
  if (typed.problem === 'tooLong') return `${noun} quá lớn: tối đa ${maxDigits} chữ số.`;
  return null;
}
