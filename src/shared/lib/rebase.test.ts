import { describe, expect, it } from 'vitest';
import { joinWords, rebaseFields } from './rebase';

describe('rebasing an edit on a newer copy', () => {
  const started = { hometown: 'Quảng Nam', names: [{ value: 'Cả' }], biography: 'Cũ' };

  it('keeps what the owner typed and takes the rest from the newer copy', () => {
    const typed = { ...started, hometown: 'Hà Tĩnh' };
    const latest = { ...started, biography: 'Bản mới của người khác' };
    const result = rebaseFields(started, typed, latest, [
      'hometown',
      'names',
      'biography',
    ] as const);
    expect(result.draft).toEqual({
      hometown: 'Hà Tĩnh',
      names: [{ value: 'Cả' }],
      biography: 'Bản mới của người khác',
    });
    expect(result.theirs).toEqual(['biography']);
    expect(result.both).toEqual([]);
  });

  it('compares lists and dates by content and reports fields changed on both sides', () => {
    const typed = { ...started, names: [{ value: 'Cả' }, { value: 'Tý' }] };
    const latest = { ...started, names: [{ value: 'Cả Hai' }] };
    const result = rebaseFields(started, typed, latest, ['hometown', 'names'] as const);
    expect(result.draft.names).toEqual([{ value: 'Cả' }, { value: 'Tý' }]);
    expect(result.both).toEqual(['names']);
    // An equal copy (new object, same content) is not a change.
    const same = rebaseFields(started, started, { ...started, names: [{ value: 'Cả' }] }, [
      'names',
    ] as const);
    expect(same.theirs).toEqual([]);
  });

  it('joins field names the Vietnamese way', () => {
    expect(joinWords([])).toBe('');
    expect(joinWords(['quê quán'])).toBe('quê quán');
    expect(joinWords(['họ tên', 'quê quán', 'ngày sinh'])).toBe('họ tên, quê quán và ngày sinh');
  });
});
