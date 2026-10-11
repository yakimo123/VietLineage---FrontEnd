import type { HeritageCategory, HeritageItem } from './heritage-data';

export type HeritageFilter = HeritageCategory | 'all' | 'Ảnh xem thử';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLocaleLowerCase('vi-VN')
    .trim();
}

export function filterHeritage(
  items: HeritageItem[],
  category: HeritageFilter,
  search: string,
): HeritageItem[] {
  const query = normalizeSearch(search);
  return items.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!query) return true;
    return normalizeSearch(`${item.title} ${item.description} ${item.category}`).includes(query);
  });
}
