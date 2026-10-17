/** A pending navigation warning may still own the native modal top layer after save. */
export function focusJoinResult(target: HTMLElement | null) {
  let frame = 0;
  const focus = () => {
    if (!target?.isConnected) return;
    if (document.querySelector('dialog[open]')) frame = requestAnimationFrame(focus);
    else target.focus();
  };
  frame = requestAnimationFrame(focus);
  return () => cancelAnimationFrame(frame);
}
