import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  observeTimelineReveals,
  TIMELINE_REVEAL_LIMIT,
  TIMELINE_SCAN_LIMIT,
} from './timeline-reveal';

function environment(reduced = false) {
  const rows = Array.from({ length: 6 }, (_, index) => ({
    dataset: { timelineKey: `entry-${index}` },
    contains: vi.fn(() => false),
    animate: vi.fn<(frames: Keyframe[], options: KeyframeAnimationOptions) => Animation>(
      () => ({ cancel: vi.fn(), onfinish: null, oncancel: null }) as unknown as Animation,
    ),
  }));
  const root = {
    isConnected: true,
    querySelectorAll: () => rows,
    contains: vi.fn(() => true),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const preference = {
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const observer = { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
  let notify: IntersectionObserverCallback;
  class Observer {
    constructor(callback: IntersectionObserverCallback) {
      notify = callback;
      return observer;
    }
  }
  const documentStub = {
    activeElement: null,
    hidden: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const windowStub = { matchMedia: () => preference, IntersectionObserver: Observer };
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('document', documentStub);
  const seen = new Set<string>();
  const start = () => observeTimelineReveals(root as unknown as HTMLElement, seen);
  const intersect = (indices = rows.map((_, index) => index), visible = true) =>
    notify(
      indices.map((index) => ({
        target: rows[index],
        isIntersecting: visible,
      })) as unknown as IntersectionObserverEntry[],
      observer as unknown as IntersectionObserver,
    );
  return { root, rows, preference, observer, documentStub, windowStub, seen, start, intersect };
}

afterEach(() => vi.unstubAllGlobals());

describe('one-shot life timeline reveal', () => {
  it('waits until visible, limits a group to three, and never translates timeline connectors', () => {
    const f = environment();
    const stop = f.start();
    f.intersect([0], false);
    expect(f.rows[0].animate).not.toHaveBeenCalled();
    f.intersect();
    expect(f.rows.filter((row) => row.animate.mock.calls.length)).toHaveLength(
      TIMELINE_REVEAL_LIMIT,
    );
    expect(f.rows[0].animate.mock.calls[0]).toEqual([
      [{ opacity: 0.35 }, { opacity: 1 }],
      expect.objectContaining({ duration: 300, delay: 0, fill: 'backwards' }),
    ]);
    expect(f.rows[2].animate.mock.calls[0][1]).toMatchObject({ delay: 64 });
    expect(f.seen.size).toBe(6);
    f.intersect();
    expect(f.rows[0].animate).toHaveBeenCalledOnce();
    stop();
  });

  it('keeps only keys across a tab revisit or background read and reveals only unseen rows', () => {
    const f = environment();
    const stop = f.start();
    f.intersect([0]);
    stop();
    const stopAgain = f.start();
    f.intersect([0, 1]);
    expect(f.rows[0].animate).toHaveBeenCalledOnce();
    expect(f.rows[1].animate).toHaveBeenCalledOnce();
    expect([...f.seen]).toEqual(['entry-0', 'entry-1']);
    stopAgain();
  });

  it('does not animate rows removed from the authorized DOM or while the document is hidden', () => {
    const f = environment();
    const stop = f.start();
    f.root.contains.mockReturnValue(false);
    f.intersect([0]);
    expect(f.rows[0].animate).not.toHaveBeenCalled();
    f.root.contains.mockReturnValue(true);
    f.documentStub.hidden = true;
    f.intersect([1]);
    expect(f.rows[1].animate).not.toHaveBeenCalled();
    stop();
  });

  it('settles active motion and stops observing when reduced motion is enabled', () => {
    const f = environment();
    const stop = f.start();
    f.intersect([0]);
    const animation = f.rows[0].animate.mock.results[0].value;
    f.preference.matches = true;
    f.preference.addEventListener.mock.calls[0][1]();
    expect(animation.cancel).toHaveBeenCalledOnce();
    expect(f.observer.disconnect).toHaveBeenCalledOnce();
    f.intersect([1]);
    expect(f.rows[1].animate).not.toHaveBeenCalled();
    expect(f.seen.size).toBe(6);
    stop();
  });

  it('leaves content static for initial reduced motion or absent observer support', () => {
    const f = environment(true);
    f.start()();
    expect(f.observer.observe).not.toHaveBeenCalled();
    expect(f.seen.size).toBe(6);
    f.preference.matches = false;
    Object.assign(f.windowStub, { IntersectionObserver: undefined });
    f.seen.clear();
    f.start()();
    expect(f.rows.every((row) => row.animate.mock.calls.length === 0)).toBe(true);
    expect(f.seen.size).toBe(6);
  });

  it('cancels every active animation and listener when the scope or tab is removed', () => {
    const f = environment();
    const stop = f.start();
    f.intersect([0, 1]);
    stop();
    for (const row of f.rows.slice(0, 2))
      expect(row.animate.mock.results[0].value.cancel).toHaveBeenCalledOnce();
    expect(f.root.removeEventListener).toHaveBeenCalledTimes(2);
    expect(f.documentStub.removeEventListener).toHaveBeenCalledOnce();
    f.intersect([2]);
    expect(f.rows[2].animate).not.toHaveBeenCalled();
  });

  it('treats a rejected animation as optional and does not retry it on each scroll', () => {
    const f = environment();
    f.rows[0].animate.mockImplementation(() => {
      throw new Error('Animation unavailable');
    });
    const stop = f.start();
    expect(() => f.intersect([0])).not.toThrow();
    f.intersect([0]);
    expect(f.rows[0].animate).toHaveBeenCalledOnce();
    stop();
  });

  it('bounds observation on a very large timeline without changing or hiding any row', () => {
    const f = environment();
    const first = f.rows[0];
    f.root.querySelectorAll = () =>
      Array.from({ length: TIMELINE_SCAN_LIMIT + 20 }, (_, i) => ({
        ...first,
        dataset: { timelineKey: `long-${i}` },
      }));
    const stop = f.start();
    expect(f.observer.observe).toHaveBeenCalledTimes(TIMELINE_SCAN_LIMIT);
    expect(first.animate).not.toHaveBeenCalled();
    stop();
  });

  it('settles on focus or page hiding, and releases a finished slot for the next group', () => {
    const f = environment();
    class TestNode {}
    vi.stubGlobal('Node', TestNode);
    const stop = f.start();
    f.intersect([0, 1]);
    const first = f.rows[0].animate.mock.results[0].value;
    first.onfinish?.call(first, {} as AnimationPlaybackEvent);
    f.intersect([2]);
    expect(f.rows[2].animate).toHaveBeenCalledOnce();
    f.rows[1].contains.mockReturnValue(true);
    f.root.addEventListener.mock.calls.find(([type]) => type === 'focusin')![1]({
      target: new TestNode(),
    });
    expect(f.rows[1].animate.mock.results[0].value.cancel).toHaveBeenCalledOnce();
    f.documentStub.hidden = true;
    f.documentStub.addEventListener.mock.calls[0][1]();
    expect(f.rows[2].animate.mock.results[0].value.cancel).toHaveBeenCalledOnce();
    stop();
  });
});
