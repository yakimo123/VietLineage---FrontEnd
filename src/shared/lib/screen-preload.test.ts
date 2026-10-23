import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FocusEvent, PointerEvent } from 'react';
import { INTENT_DELAY, intentProps } from './intent';
import { preloadScreen, registerScreens } from './screen-preload';

afterEach(() => {
  vi.useRealTimers();
  registerScreens([]);
});

const screen = () => ({ load: vi.fn(() => Promise.resolve()) });
const pointer = (element: object) => ({ currentTarget: element }) as PointerEvent<HTMLElement>;
const focus = (element: object) => ({ currentTarget: element }) as FocusEvent<HTMLElement>;

describe('warming the screen a link leads to', () => {
  it('fetches the code of the screen whose route matches the link', () => {
    const list = screen();
    const create = screen();
    const detail = screen();
    const edit = screen();
    registerScreens([
      ['/members', list],
      ['/members/new', create],
      ['/members/:memberId', detail],
      ['/members/:memberId/edit', edit],
    ]);
    preloadScreen('/members/9');
    expect(detail.load).toHaveBeenCalledTimes(1);
    preloadScreen('/members/new');
    expect(create.load).toHaveBeenCalledTimes(1);
    expect(detail.load).toHaveBeenCalledTimes(1);
    preloadScreen('/members/9/edit?from=tree#top');
    expect(edit.load).toHaveBeenCalledTimes(1);
    expect(list.load).not.toHaveBeenCalled();
  });

  it('ignores links outside the app frame and code that fails to arrive', async () => {
    const failing = { load: vi.fn(() => Promise.reject(new Error('offline'))) };
    registerScreens([['/events/:eventId', failing]]);
    preloadScreen('/families/ho-le/join');
    expect(failing.load).not.toHaveBeenCalled();
    preloadScreen('/events/1');
    expect(failing.load).toHaveBeenCalledTimes(1);
    // The failure is swallowed: following the link later shows the usual loading state.
    await Promise.resolve();
  });
});

describe('intent to follow a link', () => {
  it('warms when the pointer or focus stays a moment, at once on a press, once per ten seconds', () => {
    vi.useFakeTimers({ now: new Date('2026-10-23T10:00:00Z') });
    const warm = vi.fn();
    const props = intentProps(warm);
    const first = {};
    const second = {};
    props.onPointerMove(pointer(first));
    props.onPointerMove(pointer(first));
    vi.advanceTimersByTime(INTENT_DELAY - 1);
    expect(warm).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(warm).toHaveBeenCalledTimes(1);
    props.onFocus(focus(first));
    props.onPointerDown(pointer(first));
    vi.advanceTimersByTime(INTENT_DELAY);
    expect(warm).toHaveBeenCalledTimes(1);
    props.onPointerDown(pointer(second));
    expect(warm).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(10_000 - INTENT_DELAY - 1);
    props.onPointerDown(pointer(first));
    expect(warm).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(INTENT_DELAY + 1);
    props.onPointerDown(pointer(first));
    expect(warm).toHaveBeenCalledTimes(3);
  });

  it('warms nothing for a pointer or focus that only passes over a link', () => {
    vi.useFakeTimers();
    const warm = vi.fn();
    const props = intentProps(warm);
    const rows = [{}, {}, {}];
    for (const row of rows) {
      props.onPointerMove(pointer(row));
      vi.advanceTimersByTime(INTENT_DELAY / 2);
      props.onPointerLeave(pointer(row));
    }
    props.onFocus(focus(rows[0]!));
    props.onBlur(focus(rows[0]!));
    vi.advanceTimersByTime(INTENT_DELAY * 2);
    expect(warm).not.toHaveBeenCalled();
  });

  it('offers no pointer-enter trigger, so a pointer resting where a screen appears warms nothing', () => {
    expect(Object.keys(intentProps(vi.fn())).sort()).toEqual([
      'onBlur',
      'onFocus',
      'onPointerDown',
      'onPointerLeave',
      'onPointerMove',
    ]);
  });
});
