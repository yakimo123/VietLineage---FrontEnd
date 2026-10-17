import type { MouseEvent } from 'react';

/** Native dialogs retarget backdrop clicks to the dialog, just like padding clicks. */
export function isDialogBackdropClick(
  event: Pick<MouseEvent<HTMLDialogElement>, 'target' | 'currentTarget' | 'clientX' | 'clientY'>,
) {
  if (event.target !== event.currentTarget) return false;
  const bounds = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < bounds.left ||
    event.clientX > bounds.right ||
    event.clientY < bounds.top ||
    event.clientY > bounds.bottom
  );
}
