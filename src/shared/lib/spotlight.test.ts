import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

type Listener = (event: Record<string, unknown>) => void;

/** A page with the given preferences; frames run when `flush` is called. */
async function page({ reduce = false, hover = true } = {}) {
  const listeners: { type: string; listener: Listener; options: unknown }[] = [];
  const frames: FrameRequestCallback[] = [];
  class FakeElement {
    animate() {}
  }
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('window', {
    matchMedia: (query: string) => ({
      matches: query.includes('reduced-motion') ? reduce : hover,
    }),
  });
  vi.stubGlobal('document', {
    addEventListener: (type: string, listener: Listener, options: unknown) =>
      listeners.push({ type, listener, options }),
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  const set = vi.fn();
  const card = {
    getBoundingClientRect: () => ({ left: 100, top: 40 }),
    style: { setProperty: set },
  };
  const inside = Object.assign(Object.create(FakeElement.prototype) as object, {
    closest: (selector: string) => (selector === '[data-spotlight]' ? card : null),
  });
  const outside = Object.assign(Object.create(FakeElement.prototype) as object, {
    closest: () => null,
  });
  const { installSpotlight } = await import('./spotlight');
  const move = (target: object, x: number, y: number, pointerType = 'mouse') =>
    listeners.forEach(({ listener }) =>
      listener({ pointerType, target, clientX: x, clientY: y } as Record<string, unknown>),
    );
  const flush = () => frames.splice(0).forEach((frame) => frame(0));
  return { installSpotlight, listeners, set, inside, outside, move, flush };
}

describe('the warm light on showcase cards', () => {
  it('follows the mouse inside the card under it, once a frame', async () => {
    const { installSpotlight, listeners, set, inside, move, flush } = await page();
    installSpotlight();
    expect(listeners).toHaveLength(1);
    expect(listeners[0]).toMatchObject({ type: 'pointermove', options: { passive: true } });
    move(inside, 130, 70);
    move(inside, 160, 95);
    expect(set).not.toHaveBeenCalled();
    flush();
    // Only the latest position of the frame is applied, relative to the card.
    expect(set.mock.calls).toEqual([
      ['--spot-x', '60px'],
      ['--spot-y', '55px'],
    ]);
  });

  it('leaves other places, touch and pens alone', async () => {
    const { installSpotlight, set, inside, outside, move, flush } = await page();
    installSpotlight();
    move(outside, 10, 10);
    move(inside, 130, 70, 'touch');
    move(inside, 130, 70, 'pen');
    flush();
    expect(set).not.toHaveBeenCalled();
  });

  it('stays off with reduced motion, without a hovering pointer, and installs once', async () => {
    const still = await page({ reduce: true });
    still.installSpotlight();
    expect(still.listeners).toHaveLength(0);
    vi.resetModules();
    const touch = await page({ hover: false });
    touch.installSpotlight();
    expect(touch.listeners).toHaveLength(0);
    vi.resetModules();
    const desk = await page();
    desk.installSpotlight();
    desk.installSpotlight();
    expect(desk.listeners).toHaveLength(1);
  });
});
