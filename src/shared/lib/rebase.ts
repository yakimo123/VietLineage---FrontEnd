/**
 * Someone saved a record while the owner was editing it. Fields the owner did not touch take the
 * newer value; fields the owner changed stay theirs. `theirs` lists what the newer copy changed,
 * `both` the fields changed on both sides (the owner's value is kept for those). Values are
 * compared by content, so dates and lists count as changed only when they really differ.
 */
export function rebaseFields<T extends object, K extends keyof T>(
  started: T,
  typed: T,
  latest: T,
  keys: readonly K[],
) {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const draft = { ...typed };
  const theirs: K[] = [];
  const both: K[] = [];
  for (const key of keys) {
    const changedThere = !same(latest[key], started[key]);
    if (!changedThere) continue;
    theirs.push(key);
    if (same(typed[key], started[key])) draft[key] = latest[key];
    else if (!same(latest[key], typed[key])) both.push(key);
  }
  return { draft, theirs, both };
}

/** "giờ bắt đầu, địa điểm và nội dung" */
export function joinWords(words: readonly string[]) {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} và ${words.at(-1)}`;
}
