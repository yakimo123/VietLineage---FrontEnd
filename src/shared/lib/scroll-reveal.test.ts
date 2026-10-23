import { afterEach, describe, expect, it, vi } from 'vitest';
import { markRevealed, observeScrollReveals } from './scroll-reveal';

function environment(reduce = false) {
  const animation = { cancel: vi.fn(), onfinish: null, oncancel: null };
  const element = {
    dataset: { revealDelay: '80' },
    animate: vi.fn(() => animation),
    contains: vi.fn(() => false),
    matches: vi.fn(() => false),
    querySelector: vi.fn(() => null),
  };
  const root = {
    querySelectorAll: vi.fn(() => [element]),
    contains: vi.fn(() => true),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const preference = {
    matches: reduce,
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
    getElementById: vi.fn(() => null),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const windowStub = {
    matchMedia: vi.fn(() => preference),
    getComputedStyle: vi.fn(() => ({ getPropertyValue: (): string => '520ms' })),
    IntersectionObserver: Observer,
    location: { hash: '' },
  };
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('document', documentStub);
  const extra = {
    cancel: vi.fn(),
    addEventListener: vi.fn(),
  };
  const onReveal = vi.fn(() => [extra as unknown as Animation]);
  const cleanup = (choreography = false) =>
    observeScrollReveals(root as unknown as HTMLElement, choreography ? { onReveal } : {});
  const intersect = (visible = true) =>
    notify(
      [{ target: element, isIntersecting: visible } as unknown as IntersectionObserverEntry],
      observer as unknown as IntersectionObserver,
    );
  return {
    root,
    element,
    animation,
    extra,
    onReveal,
    preference,
    observer,
    documentStub,
    windowStub,
    cleanup,
    intersect,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('progressive public-page reveal', () => {
  it('does not hide or animate when reduced motion is requested', () => {
    const fixture = environment(true);
    fixture.cleanup()();
    expect(fixture.root.querySelectorAll).not.toHaveBeenCalled();
    expect(fixture.element.animate).not.toHaveBeenCalled();
  });

  it('observes marked blocks and releases each block before a one-shot animation', () => {
    const fixture = environment();
    const stop = fixture.cleanup();
    expect(fixture.observer.observe).toHaveBeenCalledWith(fixture.element);
    fixture.intersect(false);
    expect(fixture.element.animate).not.toHaveBeenCalled();
    fixture.intersect();
    expect(fixture.observer.unobserve).toHaveBeenCalledWith(fixture.element);
    expect(fixture.element.animate).toHaveBeenCalledWith(
      [
        { opacity: 0, transform: 'translateY(16px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 520, delay: 80, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' },
    );
    fixture.intersect();
    expect(fixture.element.animate).toHaveBeenCalledOnce();
    stop();
    expect(fixture.animation.cancel).toHaveBeenCalled();
    expect(fixture.observer.disconnect).toHaveBeenCalled();
    expect(fixture.root.removeEventListener).toHaveBeenCalled();
    expect(fixture.preference.removeEventListener).toHaveBeenCalled();
  });

  it.each(['-10', '300', 'invalid'])('bounds requested delay %s', (requested) => {
    const fixture = environment();
    fixture.element.dataset.revealDelay = requested;
    const stop = fixture.cleanup();
    fixture.intersect();
    expect(fixture.element.animate.mock.calls[0]).toBeDefined();
    const options = (
      fixture.element.animate.mock.calls as unknown as [unknown, KeyframeAnimationOptions][]
    )[0][1];
    expect(options.delay).toBe(requested === '300' ? 240 : 0);
    stop();
  });

  it.each([
    ['480ms', 480],
    ['100ms', 420],
    ['900ms', 560],
    ['invalid', 520],
  ])('uses a bounded shared motion token %s', (token, expected) => {
    const fixture = environment();
    fixture.windowStub.getComputedStyle.mockReturnValue({
      getPropertyValue: () => token as string,
    });
    const stop = fixture.cleanup();
    fixture.intersect();
    const options = (
      fixture.element.animate.mock.calls as unknown as [unknown, KeyframeAnimationOptions][]
    )[0][1];
    expect(options.duration).toBe(expected);
    stop();
  });

  it('immediately cancels active work and disconnects if preference changes to reduce', () => {
    const fixture = environment();
    const stop = fixture.cleanup();
    fixture.intersect();
    fixture.preference.matches = true;
    fixture.preference.addEventListener.mock.calls[0][1]();
    expect(fixture.animation.cancel).toHaveBeenCalledOnce();
    expect(fixture.observer.disconnect).toHaveBeenCalledOnce();
    fixture.intersect();
    expect(fixture.element.animate).toHaveBeenCalledOnce();
    stop();
  });

  it('never moves focused content', () => {
    const fixture = environment();
    const stop = fixture.cleanup();
    fixture.element.contains.mockReturnValue(true);
    fixture.intersect();
    expect(fixture.element.animate).not.toHaveBeenCalled();
    stop();
  });

  it.each(['self', 'descendant'])(
    'fades interactive %s content without moving hit targets',
    (kind) => {
      const fixture = environment();
      if (kind === 'self') fixture.element.matches.mockReturnValue(true);
      else fixture.element.querySelector.mockReturnValue({} as never);
      const stop = fixture.cleanup();
      fixture.intersect();
      expect(fixture.element.animate.mock.calls[0]).toBeDefined();
      expect((fixture.element.animate.mock.calls as unknown as [Keyframe[]][])[0][0]).toEqual([
        { opacity: 0 },
        { opacity: 1 },
      ]);
      stop();
    },
  );

  it('never moves content detached before observer delivery', () => {
    const fixture = environment();
    const stop = fixture.cleanup();
    fixture.root.contains.mockReturnValue(false);
    fixture.intersect();
    expect(fixture.element.animate).not.toHaveBeenCalled();
    stop();
  });

  it('stops a moving block immediately when keyboard focus enters it', () => {
    class FocusNode {}
    vi.stubGlobal('Node', FocusNode);
    const fixture = environment();
    const stop = fixture.cleanup();
    fixture.intersect();
    fixture.element.contains.mockReturnValue(true);
    fixture.root.addEventListener.mock.calls[0][1]({ target: new FocusNode() });
    expect(fixture.animation.cancel).toHaveBeenCalledOnce();
    stop();
    expect(fixture.animation.cancel).toHaveBeenCalledOnce();
  });

  it('cancels active motion when the document becomes hidden', () => {
    const fixture = environment();
    const stop = fixture.cleanup();
    fixture.intersect();
    fixture.documentStub.hidden = true;
    fixture.documentStub.addEventListener.mock.calls[0][1]();
    expect(fixture.animation.cancel).toHaveBeenCalledOnce();
    stop();
    expect(fixture.animation.cancel).toHaveBeenCalledOnce();
  });

  it('does not animate a native hash destination', () => {
    const fixture = environment();
    fixture.windowStub.location.hash = '#features';
    fixture.documentStub.getElementById.mockReturnValue(fixture.element as never);
    const stop = fixture.cleanup();
    fixture.intersect();
    expect(fixture.element.animate).not.toHaveBeenCalled();
    stop();
  });

  it('degrades safely if animation throws or native APIs are unavailable', () => {
    const fixture = environment();
    fixture.element.animate.mockImplementation(() => {
      throw new Error('unsupported');
    });
    const stop = fixture.cleanup();
    expect(() => fixture.intersect()).not.toThrow();
    stop();
    vi.stubGlobal('window', undefined);
    expect(() => fixture.cleanup()()).not.toThrow();
    vi.stubGlobal('window', {});
    expect(() => fixture.cleanup()()).not.toThrow();
  });

  it('adds a block’s own choreography after its reveal and settles it with the block', () => {
    class FocusNode {}
    vi.stubGlobal('Node', FocusNode);
    const fixture = environment();
    const stop = fixture.cleanup(true);
    fixture.intersect();
    expect(fixture.onReveal).toHaveBeenCalledWith(fixture.element);
    expect(fixture.element.animate).toHaveBeenCalledOnce();
    expect(fixture.extra.addEventListener).toHaveBeenCalledWith('finish', expect.any(Function));
    // Focus entering the block settles its own reveal and the extra motion together.
    fixture.element.contains.mockReturnValue(true);
    fixture.root.addEventListener.mock.calls[0][1]({ target: new FocusNode() });
    expect(fixture.animation.cancel).toHaveBeenCalledOnce();
    expect(fixture.extra.cancel).toHaveBeenCalledOnce();
    stop();
    expect(fixture.extra.cancel).toHaveBeenCalledOnce();
  });

  it('settles choreography when the page hides, on reduced motion and on cleanup', () => {
    const hidden = environment();
    hidden.cleanup(true);
    hidden.intersect();
    hidden.documentStub.hidden = true;
    hidden.documentStub.addEventListener.mock.calls[0][1]();
    expect(hidden.extra.cancel).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();

    const reduced = environment();
    reduced.cleanup(true);
    reduced.intersect();
    reduced.preference.matches = true;
    reduced.preference.addEventListener.mock.calls[0][1]();
    expect(reduced.extra.cancel).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();

    const removed = environment();
    const stop = removed.cleanup(true);
    removed.intersect();
    stop();
    expect(removed.extra.cancel).toHaveBeenCalledOnce();
  });

  it('keeps the block revealing when its choreography fails', () => {
    const fixture = environment();
    fixture.onReveal.mockImplementation(() => {
      throw new Error('unsupported');
    });
    const stop = fixture.cleanup(true);
    expect(() => fixture.intersect()).not.toThrow();
    expect(fixture.element.animate).toHaveBeenCalledOnce();
    stop();
  });

  it('leaves a block alone once the page has shown it itself', () => {
    const fixture = environment();
    markRevealed(fixture.element as unknown as Element);
    const stop = fixture.cleanup(true);
    fixture.intersect();
    expect(fixture.observer.unobserve).toHaveBeenCalledWith(fixture.element);
    expect(fixture.element.animate).not.toHaveBeenCalled();
    expect(fixture.onReveal).not.toHaveBeenCalled();
    stop();
  });
});
