import { describe, expect, it } from 'vitest';
import { childSummary } from './quick-add-summary';

describe('the summary line of the add-child box', () => {
  it('names father then mother, and the next generation', () => {
    expect(
      childSummary({
        parent: 'Nguyễn Văn An',
        role: 'FATHER',
        other: 'Lê Thị Bình',
        kind: 'BIOLOGICAL',
        generation: 2,
      }),
    ).toBe('Con của Nguyễn Văn An và Lê Thị Bình · đời 3');
    // Opened from the mother: the father is still named first.
    expect(
      childSummary({
        parent: 'Lê Thị Bình',
        role: 'MOTHER',
        other: 'Nguyễn Văn An',
        kind: 'BIOLOGICAL',
        generation: 2,
      }),
    ).toBe('Con của Nguyễn Văn An và Lê Thị Bình · đời 3');
  });

  it('leaves out an other parent not chosen yet and a generation the tree does not number', () => {
    expect(
      childSummary({ parent: 'Nguyễn Văn An', role: 'FATHER', other: null, kind: 'BIOLOGICAL' }),
    ).toBe('Con của Nguyễn Văn An');
    expect(
      childSummary({
        parent: 'Nguyễn Văn An',
        role: null,
        other: 'Lê Thị Bình',
        kind: 'BIOLOGICAL',
        generation: 0,
      }),
    ).toBe('Con của Nguyễn Văn An và Lê Thị Bình');
  });

  it('says an adopted or legal child as such', () => {
    expect(
      childSummary({
        parent: 'Lê Thị Bình',
        role: 'MOTHER',
        other: null,
        kind: 'ADOPTIVE',
        generation: 4,
      }),
    ).toBe('Con nuôi của Lê Thị Bình · đời 5');
    expect(
      childSummary({
        parent: 'Nguyễn Văn An',
        role: 'FATHER',
        other: 'Lê Thị Bình',
        kind: 'LEGAL',
      }),
    ).toBe('Con theo pháp lý của Nguyễn Văn An và Lê Thị Bình');
  });
});
