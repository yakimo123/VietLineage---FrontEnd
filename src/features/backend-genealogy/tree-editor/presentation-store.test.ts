import { describe, expect, it } from 'vitest';
import { branchLayoutScope, presentationKey } from './presentation-store';

describe('shared tree presentation', () => {
  it('addresses the same branch layout regardless of the order in which branches opened', () => {
    const ids = [22, 3];
    expect(branchLayoutScope('overview', 2, 3, ids)).toEqual(
      branchLayoutScope('overview', 2, 3, [3, 22]),
    );
    expect(ids).toEqual([22, 3]);
    expect(branchLayoutScope('branch:3', 2, 3, ids)).not.toEqual(
      branchLayoutScope('overview', 2, 3, ids),
    );
  });
  it('isolates response caches across accounts, trees and views', () => {
    const key = presentationKey(7, 3, 'appearance');
    expect(key).not.toEqual(presentationKey(8, 3, 'appearance'));
    expect(key).not.toEqual(presentationKey(7, 4, 'appearance'));
    expect(key).not.toEqual(presentationKey(7, 3, 'layout:all:s:all'));
  });
});
