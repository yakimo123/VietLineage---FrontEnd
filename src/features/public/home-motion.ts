import { MOTION_EASE, motionAllowed } from '@/shared/lib/motion';
import { markRevealed } from '@/shared/lib/scroll-reveal';

/**
 * The home page's opening: when the page opens on its hero, the heading rises line by line,
 * the photo settles, the small family tree draws its lines and the “Đời thứ 1 → Hôm nay”
 * timeline draws from left to right. It plays once per visit, never loops, and does nothing
 * with reduced motion. Links only fade in place (a click during the opening always lands);
 * everything else uses `translate`, `scale` and `opacity`, and no style is left behind.
 *
 * Beats (ms from the first frame): heading lines 60 / 160 / 260, text 300, links 420, photo 40,
 * tree card 360 and its lines 440–1400, memory card 640, timeline 600–1900.
 */
export const OPENING = {
  lineStep: 100,
  treeCard: 360,
  treeLines: 440,
  timeline: 760,
} as const;
/** The family drawing, relative to its start: partners, the tie, the stem, the rail, children. */
const FAMILY = { partner: 60, tie: 180, stem: 280, rail: 440, children: 600, child: 50 } as const;
/** Each generation on the timeline appears this long after the previous one. */
const STAGE_STEP = 240;

function play(
  element: Element | null | undefined,
  keyframes: Keyframe[],
  delay: number,
  duration: number,
  options: Omit<KeyframeAnimationOptions, 'delay' | 'duration'> = {},
): Animation[] {
  if (!element || typeof element.animate !== 'function') return [];
  try {
    return [
      element.animate(keyframes, {
        delay,
        duration,
        easing: MOTION_EASE,
        fill: 'backwards',
        ...options,
      }),
    ];
  } catch {
    // Motion is optional; the content is already in place.
    return [];
  }
}
const rise = (distance: string): Keyframe[] => [
  { opacity: 0, translate: `0 ${distance}` },
  { opacity: 1, translate: '0 0' },
];
const fade: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];

/** Line index of each word, read from where the words wrapped. */
export function lineOfWords(words: readonly Element[]): number[] {
  const tops: number[] = [];
  return words.map((word) => {
    const box = word.getBoundingClientRect();
    let line = tops.findIndex((top) => Math.abs(top - box.top) < Math.max(4, box.height / 2));
    if (line < 0) line = tops.push(box.top) - 1;
    return line;
  });
}

function inView(element: Element) {
  const box = element.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight && box.width > 0;
}

/** Badge, heading line by line, the gold underline once the lines land, then text and links. */
function playCopy(copy: HTMLElement): Animation[] {
  const words = [...copy.querySelectorAll<HTMLElement>('h1 .home-word')];
  const lines = lineOfWords(words);
  const lastLine = Math.max(0, ...lines);
  const mark = copy.querySelector<HTMLElement>('.home-hero-mark');
  const gold = mark ? getComputedStyle(mark).textDecorationColor : '';
  return [
    ...play(copy.querySelector('.home-heritage-badge'), rise('8px'), 0, 440),
    ...words.flatMap((word, index) =>
      play(word, rise('0.34em'), 60 + lines[index] * OPENING.lineStep, 600),
    ),
    // The phrase's gold underline appears once its words have landed.
    ...(gold
      ? play(
          mark,
          [{ textDecorationColor: 'transparent' }, { textDecorationColor: gold }],
          60 + lastLine * OPENING.lineStep + 420,
          400,
          { easing: 'ease-out' },
        )
      : []),
    ...play(copy.querySelector('.home-hero-description'), rise('10px'), 300, 560),
    // Links never move: keep hero CTAs legible immediately and settle smoothly.
    ...play(
      copy.querySelector('.home-hero-actions'),
      [{ opacity: 0.78 }, { opacity: 1 }],
      100,
      260,
    ),
    ...play(copy.querySelector('.home-hero-assurance'), fade, 200, 280),
    ...[...copy.querySelectorAll<HTMLElement>('.home-hero-highlights > li')].flatMap(
      (item, index) => play(item, rise('10px'), 280 + index * 70, 420),
    ),
  ];
}

/** The photo settles, its gold arch slides into place, then the two cards on it arrive. */
function playArt(art: HTMLElement): Animation[] {
  return [
    ...play(art.querySelector(':scope > figure'), rise('14px'), 40, 700),
    ...play(
      art,
      [
        { opacity: 0, translate: '-10px -6px' },
        { opacity: 1, translate: '0 0' },
      ],
      200,
      600,
      { pseudoElement: '::before' },
    ),
    ...play(
      art.querySelector('.home-floating-tree'),
      [
        { opacity: 0, scale: '0.92', transformOrigin: '100% 50%' },
        { opacity: 1, scale: '1', transformOrigin: '100% 50%' },
      ],
      OPENING.treeCard,
      380,
    ),
    ...[...art.querySelectorAll('.home-floating-tree .home-family-illustration')].flatMap(
      (family) => drawFamily(family, OPENING.treeLines),
    ),
    ...play(
      art.querySelector('.home-memory-float'),
      [
        { opacity: 0, translate: '-16px 0' },
        { opacity: 1, translate: '0 0' },
      ],
      640,
      520,
    ),
  ];
}

/**
 * A family illustration draws itself: the two partners appear, the line between them, the
 * stem down to the children's rail, the rail outwards, then each child on its drop.
 */
export function drawFamily(illustration: Element, start: number): Animation[] {
  const parents = [...illustration.querySelectorAll<HTMLElement>('.home-family-parents > span')];
  const children = [...illustration.querySelectorAll<HTMLElement>('.home-family-children > span')];
  // The stem's line starts between the partners, half a portrait above the stem itself.
  const reach = parents[0] ? parents[0].offsetHeight / 2 : 0;
  const stemFrom = `50% ${-reach}px`;
  return [
    ...parents.flatMap((parent, index) =>
      play(
        parent,
        [
          { opacity: 0, scale: '0.5' },
          { opacity: 1, scale: '1' },
        ],
        start + index * FAMILY.partner,
        300,
      ),
    ),
    ...play(
      illustration.querySelector('.home-family-parents > i'),
      [{ scale: '0 1' }, { scale: '1 1' }],
      start + FAMILY.tie,
      220,
    ),
    ...play(
      illustration.querySelector('.home-family-stem'),
      [
        { scale: '1 0', transformOrigin: stemFrom },
        { scale: '1 1', transformOrigin: stemFrom },
      ],
      start + FAMILY.stem,
      240,
    ),
    ...play(
      illustration.querySelector('.home-family-children'),
      [{ scale: '0 1' }, { scale: '1 1' }],
      start + FAMILY.rail,
      280,
      { pseudoElement: '::before' },
    ),
    ...children.flatMap((child, index) => {
      // Each child grows from the rail down its own drop.
      const drop = Number.parseFloat(getComputedStyle(child, '::before').height) || 0;
      const from = `50% ${-drop}px`;
      return play(
        child,
        [
          { opacity: 0, scale: '0', transformOrigin: from },
          { opacity: 1, scale: '1', transformOrigin: from },
        ],
        start + FAMILY.children + index * FAMILY.child,
        300,
      );
    }),
  ];
}

/** The generations timeline: each stage appears in turn and its line runs on to the next. */
export function drawTimeline(timeline: Element, start: number): Animation[] {
  const stages = [...timeline.children].filter((item) => item.tagName === 'SPAN');
  const links = [...timeline.children].filter((item) => item.tagName === 'B');
  return stages.flatMap((stage, index) => {
    const at = start + index * STAGE_STEP;
    return [
      ...play(
        stage,
        [
          { opacity: 0, translate: '-6px 0' },
          { opacity: 1, translate: '0 0' },
        ],
        at,
        380,
      ),
      ...play(stage.querySelector('i'), [{ scale: '0' }, { scale: '1' }], at, 300),
      ...play(
        links[index],
        [
          { scale: '0 1', transformOrigin: '0 50%' },
          { scale: '1 1', transformOrigin: '0 50%' },
        ],
        at + 100,
        300,
        { easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
      ),
    ];
  });
}

/** Extra motion for blocks further down as they scroll into view (see `useScrollReveal`). */
export function homeRevealChoreography(element: HTMLElement): Animation[] {
  if (element.matches('.home-timeline')) return drawTimeline(element, 120);
  if (element.matches('.home-why-card')) {
    const icon = element.querySelector('.home-why-icon');
    return play(
      icon,
      [
        { opacity: 0, scale: '0.78' },
        { opacity: 1, scale: '1' },
      ],
      110,
      360,
    );
  }
  if (element.matches('.home-ownership')) {
    return [...element.querySelectorAll<HTMLElement>('li')].flatMap((row, index) =>
      play(row, rise('8px'), 90 + index * 55, 340),
    );
  }
  if (element.matches('.home-process > article')) {
    const badge = element.querySelector(':scope > span');
    return play(
      badge,
      [
        { opacity: 0, scale: '0.72' },
        { opacity: 1, scale: '1' },
      ],
      80,
      380,
    );
  }
  const family = element.querySelector('.home-tree-art .home-family-illustration');
  return family ? drawFamily(family, 200) : [];
}

/**
 * Plays the opening when the page opens on its hero (not on a link to a section further down).
 * Returns a cleanup that settles everything at once. Focus inside the copy settles the copy, so
 * a keyboard visitor never lands on a fading link; a hidden tab or reduced motion settles all.
 */
export function startHomeOpening(page: HTMLElement): () => void {
  const hero = page.querySelector<HTMLElement>('.home-hero');
  if (!hero || !motionAllowed() || window.location.hash || !inView(hero)) return () => {};
  const copy = hero.querySelector<HTMLElement>('.home-hero-copy');
  const art = hero.querySelector<HTMLElement>('.home-hero-art');
  const timeline = page.querySelector<HTMLElement>('.home-timeline');
  const copyMotion = copy ? playCopy(copy) : [];
  const artMotion = art ? playArt(art) : [];
  const timelineMotion =
    timeline && inView(timeline)
      ? [
          ...play(timeline, fade, OPENING.timeline - 160, 400),
          ...drawTimeline(timeline, OPENING.timeline),
        ]
      : [];
  // These blocks are already shown by the opening; the scroll reveal leaves them alone.
  for (const block of [copy, art, timelineMotion.length ? timeline : null])
    if (block) markRevealed(block);

  const all = [...copyMotion, ...artMotion, ...timelineMotion];
  const settle = (animations: Animation[]) => animations.forEach((item) => item.cancel());
  const onFocus = (event: FocusEvent) => {
    if (event.target instanceof Node && copy?.contains(event.target)) settle(copyMotion);
  };
  const onVisibility = () => {
    if (document.hidden) settle(all);
  };
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onPreference = () => {
    if (preference.matches) settle(all);
  };
  hero.addEventListener('focusin', onFocus);
  document.addEventListener('visibilitychange', onVisibility);
  preference.addEventListener('change', onPreference);
  return () => {
    settle(all);
    hero.removeEventListener('focusin', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
    preference.removeEventListener('change', onPreference);
  };
}
