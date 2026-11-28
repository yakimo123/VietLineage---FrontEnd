/**
 * Invisible marks that flip the reading direction of what follows (a name ending in “gnp.exe”
 * shows as “exe.png”). A family name never needs them, so they are dropped from names and searches.
 */
const DIRECTION_MARKS = /[‪-‮⁦-⁩]/g;

export function withoutDirectionMarks(value: string) {
  return value.replace(DIRECTION_MARKS, '');
}

/** The server searches by at most 8 words separated by single spaces. */
export const MAX_SEARCH_WORDS = 8;

/** The words actually searched: direction marks dropped, spaces collapsed, at most 8 words. */
export function searchWords(value: string) {
  const words = withoutDirectionMarks(value).trim().split(/\s+/).filter(Boolean);
  return { text: words.slice(0, MAX_SEARCH_WORDS).join(' '), cut: words.length > MAX_SEARCH_WORDS };
}
