import { describe, expect, it } from 'vitest';
import { heritageItems } from './heritage-data';
import { filterHeritage } from './heritage-utils';

describe('filterHeritage', () => {
  it('finds Vietnamese titles without requiring accent marks', () => {
    expect(filterHeritage(heritageItems, 'all', 'khong gian').map((item) => item.id)).toEqual([
      'khong-gian-tho-tu',
    ]);
    expect(filterHeritage(heritageItems, 'all', 'DANG LE').map((item) => item.id)).toEqual([
      'nghi-thuc-dang-le',
    ]);
  });

  it('combines category and search and returns an empty result when neither matches', () => {
    expect(filterHeritage(heritageItems, 'Trang phục', 'ao le').map((item) => item.id)).toEqual([
      'sac-mau-ao-le',
    ]);
    expect(filterHeritage(heritageItems, 'Không gian', 'ao le')).toEqual([]);
  });
});
