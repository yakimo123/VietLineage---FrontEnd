/** “Nguyễn Văn An” → “An”; ignores a trailing “— note” or “(note)” in test or display names. */
export function givenName(fullName: string) {
  const name = fullName
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+[—–-]\s+/)[0]!
    .trim();
  return name.split(/\s+/).at(-1) ?? name;
}
