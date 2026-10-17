import { describe, expect, it } from 'vitest';
import { nextTabIndex } from './tab-navigation';

describe('horizontal tab navigation', () => {
  it.each([
    ['ArrowRight', 0, 4, 1],
    ['ArrowRight', 3, 4, 0],
    ['ArrowLeft', 0, 4, 3],
    ['ArrowLeft', 2, 4, 1],
    ['Home', 3, 4, 0],
    ['End', 0, 4, 3],
    ['ArrowRight', 0, 1, 0],
    ['ArrowUp', 1, 4, null],
    ['Tab', 1, 4, null],
    ['ArrowRight', 0, 0, null],
  ])('%s from %s in %s tabs returns %s', (key, current, count, expected) => {
    expect(nextTabIndex(key as string, current as number, count as number)).toBe(expected);
  });
});
