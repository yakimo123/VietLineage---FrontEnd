import { describe, expect, it } from 'vitest';
import { unresolvedReadFeedback, type ReadFeedbackRecord } from './read-feedback';

function record(
  id: number,
  ids: string[],
  status: ReadFeedbackRecord['status'],
  opening = true,
): ReadFeedbackRecord {
  return {
    id,
    submittedAt: id,
    status,
    paused: false,
    variables: { ids, read: true, opening },
    error: null,
  };
}

describe('read feedback supersession', () => {
  it('keeps an earlier failure when a different notification succeeds', () => {
    expect(
      unresolvedReadFeedback([record(1, ['a'], 'error'), record(2, ['b'], 'success')]).map(
        (item) => item.id,
      ),
    ).toEqual([1]);
  });
  it('clears the old failure only when the same notification succeeds', () => {
    expect(
      unresolvedReadFeedback([record(1, ['a'], 'error'), record(2, ['a'], 'success')]),
    ).toEqual([]);
  });
  it('keeps only unresolved IDs when a batch was partially superseded', () => {
    expect(
      unresolvedReadFeedback([record(1, ['a', 'b'], 'error'), record(2, ['b'], 'success')])[0]
        .variables.ids,
    ).toEqual(['a']);
  });
  it('a later explicit mark-read write also resolves opening feedback', () => {
    expect(
      unresolvedReadFeedback([record(1, ['a'], 'error'), record(2, ['a'], 'success', false)]),
    ).toEqual([]);
  });
  it('orders same-tick attempts by mutation ID and exposes retry pending rather than the old error', () => {
    const attempts = [record(2, ['a'], 'pending'), record(1, ['a'], 'error')].map((item) => ({
      ...item,
      submittedAt: 1,
    }));
    expect(unresolvedReadFeedback(attempts).map((item) => item.id)).toEqual([2]);
  });
  it('ignores undefined variables and non-opening failures', () => {
    expect(
      unresolvedReadFeedback([
        { ...record(1, ['a'], 'error'), variables: undefined },
        record(2, ['b'], 'error', false),
      ]),
    ).toEqual([]);
  });
});
