import { backendWebsiteRepository as repository } from './repository';

/**
 * The server ends every guest access code issued before the clan page was last taken down
 * (gỡ xuất bản, đổi người xem, lưu lại lời giới thiệu khi trang đang hiển thị), but its list of
 * codes keeps recording them as active. After such a step this browser remembers when the newest
 * earlier code was issued, so the list can mark those codes as ended. Only that time is kept,
 * never a code; without it the list shows what the server records.
 */
const kept = new Map<string, string>();
const keyOf = (userId: string, clanId: number) =>
  `vietlineage.website-codes-ended.${userId}.${clanId}`;

export function codesEndedAt(userId: string, clanId: number): string | null {
  const key = keyOf(userId, clanId);
  try {
    return localStorage.getItem(key) ?? kept.get(key) ?? null;
  } catch {
    return kept.get(key) ?? null;
  }
}

/** Call once the server has taken the page down or changed its readers. Never throws. */
export async function rememberCodesEnded(userId: string, clanId: number) {
  try {
    const newest = (await repository.codes(clanId, 0)).content[0]?.issuedAt;
    if (!newest || Number.isNaN(Date.parse(newest))) return;
    const known = codesEndedAt(userId, clanId);
    if (known && Date.parse(known) >= Date.parse(newest)) return;
    const key = keyOf(userId, clanId);
    kept.set(key, newest);
    try {
      localStorage.setItem(key, newest);
    } catch {
      // Remembered for this visit only.
    }
  } catch {
    // The list then shows the states the server records.
  }
}
