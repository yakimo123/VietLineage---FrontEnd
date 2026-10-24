import { motionAllowed } from './motion';

let installed = false;

/**
 * The warm light on a few showcase cards ([data-spotlight], see global.css) follows the mouse:
 * one listener for the whole page tells the card under the pointer where the pointer is, at most
 * once a frame. Only for a mouse or trackpad on a screen that can hover, never with reduced
 * motion; touch screens and keyboards see the cards as they always were.
 */
export function installSpotlight() {
  if (installed || typeof window === 'undefined' || !motionAllowed()) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  installed = true;
  let frame = 0;
  let latest: { card: HTMLElement; x: number; y: number } | null = null;
  const place = () => {
    frame = 0;
    if (!latest) return;
    const { card, x, y } = latest;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--spot-x', `${Math.round(x - box.left)}px`);
    card.style.setProperty('--spot-y', `${Math.round(y - box.top)}px`);
  };
  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      const card = event.target.closest<HTMLElement>('[data-spotlight]');
      if (!card) return;
      latest = { card, x: event.clientX, y: event.clientY };
      frame ||= requestAnimationFrame(place);
    },
    { passive: true },
  );
}
