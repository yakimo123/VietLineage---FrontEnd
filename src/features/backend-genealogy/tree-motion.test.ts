import { afterEach, describe, expect, it, vi } from 'vitest';
import { cancelTreeMotion, playRearrange, playZoom } from './tree-motion';

function element(key = '') {
  type Played = {
    cancel: ReturnType<typeof vi.fn>;
    onfinish: (() => void) | null;
    oncancel: (() => void) | null;
  };
  const animations: Played[] = [];
  const target = {
    dataset: { motionKey: key },
    contains: () => false,
    getBoundingClientRect: () => ({ left: 60, top: 40, width: 204, height: 104 }),
    animate: vi.fn<(frames: Keyframe[], options: KeyframeAnimationOptions) => Played>(() => {
      const animation: Played = { cancel: vi.fn(), onfinish: null, oncancel: null };
      animations.push(animation);
      return animation;
    }),
  };
  return { target, animations };
}
type Target = ReturnType<typeof element>['target'];
const hosts: ParentNode[] = [];
function drawing(cards: Target[], lines: Target[] = []) {
  const host = {
    contains: (target: Target) => [...cards, ...lines].includes(target),
    querySelectorAll: (selector: string) => (selector === '[data-motion-key]' ? cards : lines),
  } as unknown as ParentNode;
  hosts.push(host);
  return host;
}
afterEach(() => {
  hosts.forEach(cancelTreeMotion);
  hosts.length = 0;
});

describe('tree motion lifecycle', () => {
  it('keeps connectors hidden until every incoming or moving card has settled', () => {
    const survivor = element('p:1');
    const newcomer = element('p:2');
    const lines = element();
    const host = drawing([survivor.target, newcomer.target], [lines.target]);
    playRearrange(host, new Map([['p:1', { left: 100, top: 40 } as DOMRect]]), 1);
    const survivorTiming = survivor.target.animate.mock.calls[0]![1];
    const entryTiming = newcomer.target.animate.mock.calls[0]![1];
    const lineTiming = lines.target.animate.mock.calls[0]![1];
    expect(lineTiming.fill).toBe('backwards');
    expect(Number(lineTiming.delay)).toBeGreaterThanOrEqual(Number(survivorTiming.duration));
    expect(Number(lineTiming.delay)).toBeGreaterThanOrEqual(
      Number(entryTiming.delay) + Number(entryTiming.duration),
    );
  });

  it('cancels earlier card/connector effects when another layout arrives', () => {
    const card = element('p:1');
    const lines = element();
    const host = drawing([card.target], [lines.target]);
    const before = new Map([['p:1', { left: 100, top: 40 } as DOMRect]]);
    playRearrange(host, before, 1);
    playRearrange(host, before, 1);
    expect(card.animations[0]!.cancel).toHaveBeenCalledOnce();
    expect(lines.animations[0]!.cancel).toHaveBeenCalledOnce();
    expect(card.animations[1]!.cancel).not.toHaveBeenCalled();
  });

  it('replaces a running zoom, while leaving another tree alone', () => {
    const first = element();
    const other = element();
    drawing([first.target, other.target]);
    playZoom(first.target as unknown as Element, 1.1, '50% 50%');
    playZoom(other.target as unknown as Element, 1.1, '50% 50%');
    playZoom(first.target as unknown as Element, 1.2, '50% 50%');
    expect(first.animations[0]!.cancel).toHaveBeenCalledOnce();
    expect(other.animations[0]!.cancel).not.toHaveBeenCalled();
  });

  it('releases completed effects so later cleanup only cancels current motion', () => {
    const card = element();
    const host = drawing([card.target]);
    playZoom(card.target as unknown as Element, 1.1, '50% 50%');
    card.animations[0]!.onfinish?.();
    cancelTreeMotion(host);
    expect(card.animations[0]!.cancel).not.toHaveBeenCalled();
  });

  it('leaves the static tree usable when a browser rejects an animation', () => {
    const card = element();
    const host = drawing([card.target]);
    card.target.animate.mockImplementation(() => {
      throw new Error('Animation unavailable');
    });
    expect(() => playZoom(card.target as unknown as Element, 1.1, '50% 50%')).not.toThrow();
    expect(() => cancelTreeMotion(host)).not.toThrow();
  });
});
