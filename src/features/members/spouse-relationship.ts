import type { Member } from './types';

/** A spouse link is independent of Đời/Thế hệ, age and gender. */
export function spouseRelationshipError(
  members: Member[],
  memberId: string,
  spouseId: string | undefined,
  parents?: { fatherId?: string; motherId?: string },
): string | undefined {
  if (!spouseId) return;
  if (memberId === spouseId) return 'Không thể chọn chính thành viên làm vợ hoặc chồng.';
  const spouse = members.find((member) => member.id === spouseId);
  if (!spouse) return 'Thành viên được chọn không còn trong dữ liệu.';
  const previous = members.find((member) => member.id === memberId);
  if (
    members.some(
      (member) =>
        member.spouseId === memberId && member.id !== previous?.spouseId && member.id !== spouseId,
    )
  )
    return 'Liên kết hôn phối hiện tại không nhất quán. Cần đối chiếu trước khi liên kết mới.';
  if (
    (spouse.spouseId && spouse.spouseId !== memberId) ||
    members.some(
      (member) => member.id !== memberId && member.id !== spouseId && member.spouseId === spouseId,
    )
  )
    return 'Thành viên này đã có liên kết hôn phối. Cần đối chiếu quan hệ hiện tại trước.';

  const records = new Map(
    members.map((member) => [
      member.id,
      member.id === memberId && parents ? { ...member, ...parents } : member,
    ]),
  );
  const hasAncestor = (id: string, ancestorId: string) => {
    const visited = new Set<string>();
    const queue = [id];
    while (queue.length) {
      const currentId = queue.pop()!;
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      const current = records.get(currentId);
      for (const parentId of [current?.fatherId, current?.motherId]) {
        if (parentId === ancestorId) return true;
        if (parentId) queue.push(parentId);
      }
    }
    return false;
  };
  if (hasAncestor(memberId, spouseId) || hasAncestor(spouseId, memberId))
    return 'Không thể liên kết hôn phối giữa tổ tiên và hậu duệ.';
}
