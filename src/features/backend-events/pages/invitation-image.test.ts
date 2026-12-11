import { describe, expect, it } from 'vitest';
import { invitationText, wrapInvitationText } from './invitation-image';

describe('event invitation', () => {
  it('keeps Vietnamese names and manually edited content without inventing a link', () => {
    const result = invitationText({
      clan: 'Dòng họ Nguyễn',
      event: 'Giỗ tổ',
      recipient: 'Con cháu',
      time: '10:00, 10/12/2026',
      location: 'Nhà thờ họ',
      organizer: 'Ban tổ chức',
      message: 'Trân trọng kính mời.',
    });
    expect(result).toContain('Dòng họ Nguyễn');
    expect(result).toContain('Kính mời: Con cháu');
    expect(result).toContain('Địa điểm: Nhà thờ họ');
    expect(result).not.toContain('https://');
  });

  it('wraps long words and preserves explicit line breaks', () => {
    const measure = (value: string) => Array.from(value).length;
    expect(wrapInvitationText('abcdef', 3, measure)).toEqual(['abc', 'def']);
    expect(wrapInvitationText('a\nb', 3, measure)).toEqual(['a', 'b']);
    expect(wrapInvitationText('abc def ghi', 5, measure)).toEqual(['abc', 'def', 'ghi']);
  });

  it.each([180, 240])(
    'fits every line of a %i-character field with uneven glyph widths',
    (length) => {
      const text = 'a xyzW '.repeat(Math.ceil(length / 7)).slice(0, length);
      const measure = (value: string) =>
        Array.from(value).reduce((width, char) => width + (char === 'W' ? 4 : 1), 0);
      const lines = wrapInvitationText(text, 5, measure);
      expect(lines.every((line) => measure(line) <= 5)).toBe(true);
      expect(lines.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''));
    },
  );
});
