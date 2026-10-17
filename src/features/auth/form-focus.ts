/** Wait for React to attach validation messages before focusing their control. */
export function focusFirstInvalidControl(form: HTMLFormElement) {
  requestAnimationFrame(() => {
    if (!form.isConnected) return;
    form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}
