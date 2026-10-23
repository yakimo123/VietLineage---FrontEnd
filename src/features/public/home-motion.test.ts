import { describe, expect, it } from 'vitest';
import { lineOfWords } from './home-motion';

const word = (top: number, height = 68) =>
  ({ getBoundingClientRect: () => ({ top, height }) }) as unknown as Element;

describe('home heading lines', () => {
  it('groups words by the line they wrapped onto, in reading order', () => {
    expect(
      lineOfWords([word(240), word(242), word(240.5), word(308), word(309), word(377)]),
    ).toEqual([0, 0, 0, 1, 1, 2]);
  });

  it('treats a single line and an empty heading as such', () => {
    expect(lineOfWords([word(10), word(10.2)])).toEqual([0, 0]);
    expect(lineOfWords([])).toEqual([]);
  });

  it('keeps a small tolerance for very short words', () => {
    expect(lineOfWords([word(0, 2), word(3, 2), word(10, 2)])).toEqual([0, 0, 1]);
  });
});
