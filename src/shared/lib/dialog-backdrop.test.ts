import { describe, expect, it } from 'vitest';
import { isDialogBackdropClick } from './dialog-backdrop';

const dialog = {
  getBoundingClientRect: () => ({ left: 100, right: 500, top: 80, bottom: 380 }),
} as HTMLDialogElement;

describe('native dialog backdrop hit testing', () => {
  it('keeps clicks on dialog padding and borders inside the dialog', () => {
    for (const [clientX, clientY] of [
      [110, 90],
      [100, 80],
      [500, 380],
      [300, 200],
    ]) {
      expect(
        isDialogBackdropClick({ target: dialog, currentTarget: dialog, clientX, clientY }),
      ).toBe(false);
    }
  });

  it('only accepts retargeted clicks outside the dialog bounds', () => {
    for (const [clientX, clientY] of [
      [99, 200],
      [501, 200],
      [300, 79],
      [300, 381],
    ]) {
      expect(
        isDialogBackdropClick({ target: dialog, currentTarget: dialog, clientX, clientY }),
      ).toBe(true);
    }
    expect(
      isDialogBackdropClick({
        target: {} as HTMLElement,
        currentTarget: dialog,
        clientX: 0,
        clientY: 0,
      }),
    ).toBe(false);
  });
});
