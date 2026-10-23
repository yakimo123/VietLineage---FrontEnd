import { MOTION_EASE } from '@/shared/lib/motion';

/**
 * Motion for the family tree, kept out of the components: every helper is a no-op when the
 * visitor asks for reduced motion or the browser cannot animate, so the drawing simply updates.
 * Only `translate`, `scale`, `opacity` and `transform` are animated — nothing that moves layout.
 */
export { motionAllowed } from '@/shared/lib/motion';
export const TREE_EASE = MOTION_EASE;
/** Above this many cards a rearrangement just cross-fades, to stay smooth on large trees. */
export const MOTION_CARD_LIMIT = 220;
/** The first-open growth plays only on trees up to this size. */
export const GROWTH_CARD_LIMIT = 150;

const cardsIn = (host: ParentNode) => host.querySelectorAll<HTMLElement>('[data-motion-key]');

/** Screen boxes of the drawn cards, read just before the drawing changes. */
export function snapshotCards(host: ParentNode) {
  const cards = cardsIn(host);
  if (cards.length > MOTION_CARD_LIMIT) return null;
  const boxes = new Map<string, DOMRect>();
  cards.forEach((card) => boxes.set(card.dataset.motionKey!, card.getBoundingClientRect()));
  return boxes;
}

/**
 * FLIP after a new drawing replaced the old one: cards still shown glide from where they were on
 * screen, new ones fade in, and the lines (with hearts and rings) are redrawn once the cards have
 * arrived, so no line ever points at a card that is still moving. `zoom` converts screen pixels
 * into the drawing's own pixels.
 */
export function playRearrange(host: ParentNode, before: Map<string, DOMRect>, zoom: number) {
  const cards = cardsIn(host);
  if (cards.length > MOTION_CARD_LIMIT) return;
  cards.forEach((card) => {
    const old = before.get(card.dataset.motionKey!);
    const now = card.getBoundingClientRect();
    if (old) {
      const dx = (old.left - now.left) / zoom,
        dy = (old.top - now.top) / zoom;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      card.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], {
        duration: 460,
        easing: TREE_EASE,
      });
    } else
      card.animate(
        [
          { opacity: 0, scale: '0.94' },
          { opacity: 1, scale: '1' },
        ],
        { duration: 320, delay: 180, easing: TREE_EASE, fill: 'backwards' },
      );
  });
  host.querySelectorAll('.tree-connectors, .api-tree-heart, .api-tree-ring').forEach((line) =>
    line.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 280,
      delay: 360,
      easing: 'ease-out',
      fill: 'backwards',
    }),
  );
}

/** A zoom step: the drawing scales from its previous size around `origin` (CSS percentages). */
export function playZoom(drawing: Element, ratio: number, origin: string) {
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) < 0.001) return;
  drawing.animate(
    [
      { transform: `scale(${ratio})`, transformOrigin: origin },
      { transform: 'scale(1)', transformOrigin: origin },
    ],
    { duration: 240, easing: TREE_EASE },
  );
}
