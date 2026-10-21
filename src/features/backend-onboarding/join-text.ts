import { foldVietnamese } from '@/features/backend-members/MemberPicker';

/** Invitation codes are 12 letters/digits; people paste them with spaces or in lowercase. */
export function normaliseInviteCode(value: string) {
  return value.replace(/[\s-]+/g, '').toUpperCase();
}
export function inviteCodeProblem(code: string) {
  if (!code) return 'Hãy nhập mã mời.';
  if (!/^[0-9A-Z]{12}$/.test(code)) return 'Mã mời gồm 12 chữ và số, ví dụ 7A0B120276D3.';
  return null;
}

/** “Dòng họ Lê Đình Hà Tĩnh” → “LE-DINH-HA-TINH”: a short, readable clan code. */
export function suggestClanCode(name: string) {
  const words = foldVietnamese(name)
    .replace(/^(dong\s+)?ho\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.join('-').toUpperCase().slice(0, 40).replace(/-+$/, '');
}
export function clanCodeProblem(code: string) {
  if (code.length < 2) return 'Mã dòng họ cần ít nhất 2 ký tự.';
  if (code.length > 50) return 'Mã dòng họ tối đa 50 ký tự.';
  if (!/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(code))
    return 'Chỉ dùng chữ in hoa không dấu, chữ số và dấu gạch ngang, ví dụ LE-DINH-HA-TINH.';
  return null;
}

/** Every searched word must appear in the clan's name, code or description (accents ignored). */
export function clanMatches(
  clan: { name: string; code?: string | null; description?: string | null },
  query: string,
  place: string,
) {
  const text = foldVietnamese(`${clan.name} ${clan.code ?? ''} ${clan.description ?? ''}`);
  const words = [
    ...foldVietnamese(query).split(/\s+/),
    ...foldVietnamese(place).split(/\s+/),
  ].filter(Boolean);
  return words.every((word) => text.includes(word));
}
