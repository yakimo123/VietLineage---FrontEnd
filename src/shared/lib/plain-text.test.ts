import { describe, expect, it } from 'vitest';
import { MAX_SEARCH_WORDS, searchWords, withoutDirectionMarks } from './plain-text';

describe('plain text for names and searches (V3)', () => {
  it('drops the marks that flip the reading direction of a name', () => {
    expect(withoutDirectionMarks('Ảnh‮gnp.exe')).toBe('Ảnhgnp.exe');
    expect(withoutDirectionMarks('⁦Trần Văn Đức⁩')).toBe('Trần Văn Đức');
    expect(withoutDirectionMarks('Nguyễn Thị Mai')).toBe('Nguyễn Thị Mai');
  });

  it('searches by at most 8 words with single spaces, and says when words were left out', () => {
    expect(searchWords('  Trần   Văn  Đức ')).toEqual({ text: 'Trần Văn Đức', cut: false });
    const long = searchWords('một hai ba bốn năm sáu bảy tám chín mười');
    expect(long).toEqual({ text: 'một hai ba bốn năm sáu bảy tám', cut: true });
    expect(long.text.split(' ')).toHaveLength(MAX_SEARCH_WORDS);
    expect(searchWords('‮  ')).toEqual({ text: '', cut: false });
  });
});
