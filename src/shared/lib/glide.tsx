import {
  useInsertionEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { MOTION_EASE, motionAllowed } from './motion';

/** A soft spring as [progress, at %] points between rest and target: about 4.6 % past it at most. */
const SPRING: readonly (readonly [number, number])[] = [
  [0.047, 4.2],
  [0.161, 8.3],
  [0.306, 12.5],
  [0.458, 16.7],
  [0.601, 20.8],
  [0.726, 25],
  [0.828, 29.2],
  [0.907, 33.3],
  [0.965, 37.5],
  [1.005, 41.7],
  [1.029, 45.8],
  [1.042, 50],
  [1.046, 54.2],
  [1.045, 58.3],
  [1.04, 62.5],
  [1.033, 66.7],
  [1.026, 70.8],
  [1.02, 75],
  [1.014, 79.2],
  [1.009, 83.3],
  [1.005, 87.5],
  [1.002, 91.7],
];
const OVERSHOOT = Math.max(...SPRING.map(([value]) => value)) - 1;
/** The spring with only `give` (0…1) of its overshoot, as a CSS linear() curve. */
const springCurve = (give: number) =>
  `linear(0, ${SPRING.map(([value, at]) => `${value > 1 ? Math.round((1 + (value - 1) * give) * 1000) / 1000 : value} ${at}%`).join(', ')}, 1)`;

/** The same curve as the --ease-spring token. */
export const SPRING_EASE = springCurve(1);
/**
 * The spring for a script animation, with `give` (0…1) of its overshoot; browsers without CSS
 * linear() get the usual ease-out curve instead.
 */
export function springEase(give = 1) {
  return typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)')
    ? springCurve(Math.min(1, Math.max(0, give)))
    : MOTION_EASE;
}

/** How long the highlight takes to reach the new choice. */
export const GLIDE_DURATION = 360;

/** The chosen option of a group: a pressed toggle, a checked radio, a selected tab. */
const CHOSEN =
  ':scope > [aria-pressed="true"], :scope > [aria-checked="true"], :scope > [aria-selected="true"]';
/** What a chosen option's highlight is made of; the pill borrows these while it travels. */
const LOOK = [
  'background-color',
  'box-shadow',
  ...['top', 'right', 'bottom', 'left'].flatMap((side) => [
    `border-${side}-width`,
    `border-${side}-style`,
    `border-${side}-color`,
  ]),
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
];

type Box = { x: number; y: number; w: number; h: number };
const boxOf = (option: HTMLElement): Box => ({
  x: option.offsetLeft,
  y: option.offsetTop,
  w: option.offsetWidth,
  h: option.offsetHeight,
});
const same = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** Where the pill is right now, mid-flight included, in the group's own coordinates. */
function pillBox(group: HTMLElement, pill: HTMLElement): Box {
  const outer = group.getBoundingClientRect(),
    inner = pill.getBoundingClientRect();
  return {
    x: inner.left - outer.left - group.clientLeft + group.scrollLeft,
    y: inner.top - outer.top - group.clientTop + group.scrollTop,
    w: inner.width,
    h: inner.height,
  };
}

/**
 * The chosen option's highlight as it looks at rest, read from a bare copy of it (same classes and
 * state, no children): the option itself is mid-change and its highlight is cleared in flight.
 */
function lookOf(group: HTMLElement, option: HTMLElement) {
  const probe = option.cloneNode(false) as HTMLElement;
  probe.removeAttribute('id');
  probe.classList.add('vl-glide-probe');
  group.append(probe);
  const style = getComputedStyle(probe);
  const look = LOOK.map((name) => [name, style.getPropertyValue(name)] as const);
  probe.remove();
  return look;
}

function glide(
  group: HTMLElement,
  pill: HTMLElement,
  option: HTMLElement,
  from: Box,
  to: Box,
  token: string,
) {
  for (const [name, value] of lookOf(group, option)) pill.style.setProperty(name, value);
  pill.getAnimations().forEach((animation) => animation.cancel());
  pill.style.left = `${to.x}px`;
  pill.style.top = `${to.y}px`;
  pill.style.width = `${to.w}px`;
  pill.style.height = `${to.h}px`;
  // Moving only (options of one size) stays on the compositor, smooth even while the page
  // renders what was chosen; a change of size is animated as such so rounded ends keep their shape.
  const resize = from.w !== to.w || from.h !== to.h;
  // The spring carries each edge a little past where it stops; near the group's own edge it gives
  // less, so the pill never leaves the group (an edge may use half the space left before it).
  const width = Math.max(group.scrollWidth, group.clientWidth),
    height = Math.max(group.scrollHeight, group.clientHeight);
  const room = (travel: number, space: number) =>
    travel > 0 ? Math.max(0, space) / 2 / (travel * OVERSHOOT) : 1;
  const give = Math.min(
    1,
    room(to.x + to.w - (from.x + from.w), width - (to.x + to.w)),
    room(from.x - to.x, to.x),
    room(to.y + to.h - (from.y + from.h), height - (to.y + to.h)),
    room(from.y - to.y, to.y),
  );
  const animation = pill.animate(
    [
      {
        opacity: 1,
        transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)`,
        ...(resize && { width: `${from.w}px`, height: `${from.h}px` }),
      },
      {
        opacity: 1,
        transform: 'none',
        ...(resize && { width: `${to.w}px`, height: `${to.h}px` }),
      },
    ],
    { duration: GLIDE_DURATION, easing: springEase(give), fill: 'forwards' },
  );
  const settle = () => {
    if (group.dataset.gliding === token) delete group.dataset.gliding;
  };
  animation.finished.then(() => {
    settle();
    // The option takes its highlight back (fading in, if its own style says so) over the pill;
    // the pill steps away once that is done.
    const fading = option.getAnimations().filter((item) => item instanceof CSSTransition);
    void Promise.allSettled(fading.map((item) => item.finished)).then(() => animation.cancel());
  }, settle);
}

let flights = 0;

/**
 * A sliding highlight for a group of options (tabs, filters, segmented choices): choosing another
 * option sends the highlight gliding there with a soft spring instead of jumping. Put `ref` on the
 * group, render `pill` as its last child, and pass whatever identifies the current choice.
 *
 * The pill only shows in flight. It borrows the chosen option's own highlight (background, border,
 * radius, shadow) and, while it travels, the options' highlights stay clear (`data-gliding` on the
 * group, see global.css); on arrival the option takes its highlight back and the pill steps away.
 * So every group keeps its style and looks exactly as before at rest, and with reduced motion
 * nothing is added at all. Options must be direct children marked with aria-pressed, aria-checked
 * or aria-selected, and must not paint a background when not chosen: the pill passes beneath them.
 */
export function useGlide<T extends HTMLElement>(
  chosen: unknown,
): { ref: RefObject<T | null>; pill: ReactNode } {
  const ref = useRef<T>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const [allowed] = useState(motionAllowed);
  /** The option chosen at the last render, and where its highlight sits (kept fresh on resize). */
  const lastOption = useRef<HTMLElement | null>(null);
  const last = useRef<Box | null>(null);
  const watched = useRef<{ group: HTMLElement; dispose: () => void } | null>(null);
  /** The flight marked on the group for the choice being committed. */
  const marked = useRef<string | null>(null);

  // Whenever the group appears (a group may show up after the first render), mark it and keep
  // track of where its chosen option sits: longer labels, a wrapping row or a resized window
  // move the options.
  useLayoutEffect(() => {
    const group = ref.current,
      glider = pill.current;
    if (!allowed || (group && watched.current?.group === group)) return;
    watched.current?.dispose();
    watched.current = null;
    lastOption.current = null;
    last.current = null;
    if (!group || !glider) return;
    group.dataset.glide = '';
    const measure = () => {
      const option = group.querySelector<HTMLElement>(CHOSEN);
      return option ? boxOf(option) : null;
    };
    // WAAPI effects do not obey the CSS reduced-motion override. Cancel the pill itself and
    // hand the selected option its real highlight back when motion or geometry changes.
    const settle = () => {
      delete group.dataset.gliding;
      marked.current = null;
      glider.getAnimations().forEach((animation) => animation.cancel());
      lastOption.current = group.querySelector<HTMLElement>(CHOSEN);
      last.current = measure();
    };
    lastOption.current = group.querySelector<HTMLElement>(CHOSEN);
    last.current = measure();
    const watch =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            const current = measure();
            if (last.current && current && !same(last.current, current)) settle();
            else last.current = current;
          });
    if (watch) {
      watch.observe(group);
      for (const child of group.children) if (child !== glider) watch.observe(child);
    }
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    preference.addEventListener('change', settle);
    window.addEventListener('resize', settle);
    watched.current = {
      group,
      dispose: () => {
        watch?.disconnect();
        preference.removeEventListener('change', settle);
        window.removeEventListener('resize', settle);
        settle();
        delete group.dataset.glide;
      },
    };
  });
  useLayoutEffect(
    () => () => {
      watched.current?.dispose();
      watched.current = null;
    },
    [],
  );

  // As soon as the new choice is in the page, before anything reads the layout (which settles
  // styles): the highlight leaving the old option and the one arriving at the new option must not
  // fade on their own, the pill carries them.
  useInsertionEffect(() => {
    const group = ref.current;
    if (!allowed || !motionAllowed() || !group || !pill.current || !lastOption.current) return;
    const option = group.querySelector<HTMLElement>(CHOSEN);
    if (!option || option === lastOption.current) return;
    marked.current = String(++flights);
    group.dataset.gliding = marked.current;
  }, [chosen, allowed]);

  useLayoutEffect(() => {
    const group = ref.current,
      glider = pill.current;
    const token = marked.current ?? String(++flights);
    marked.current = null;
    if (!allowed || !group || !glider) return;
    const option = group.querySelector<HTMLElement>(CHOSEN);
    const before = lastOption.current;
    lastOption.current = option;
    if (!motionAllowed()) {
      delete group.dataset.gliding;
      glider.getAnimations().forEach((animation) => animation.cancel());
      last.current = option ? boxOf(option) : null;
      return;
    }
    if (option === before) return;
    if (!option) {
      glider.getAnimations().forEach((animation) => animation.cancel());
      delete group.dataset.gliding;
      last.current = null;
      return;
    }
    group.dataset.gliding = token;
    const from = glider.getAnimations().length ? pillBox(group, glider) : last.current;
    const to = boxOf(option);
    last.current = to;
    if (!from || from.w === 0 || to.w === 0 || same(from, to)) {
      delete group.dataset.gliding;
      return;
    }
    glide(group, glider, option, from, to, token);
  }, [chosen, allowed]);

  return {
    ref,
    pill: allowed ? <span ref={pill} className="vl-glide" aria-hidden="true" /> : null,
  };
}
