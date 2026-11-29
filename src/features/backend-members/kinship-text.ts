import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';

/** Server wording “cha của cha” reads better as “ông nội”; “phối ngẫu” as vợ/chồng. */
export function readableKinship(text: string | null | undefined, target?: BackendNode) {
  if (!text) return '';
  // Keep the address concise; family history and uncertainty still have their own wording.
  let value = text
    .replace(/\s+\((?:anh|chị|em|người|phối ngẫu)\s+(?:[^()]|\([^()]*\))*\)/gu, '')
    .replace(/(\S)\s+họ(?=\s*(?:hoặc|của|\(|$))/gu, '$1')
    .replace(/cha của cha/g, 'ông nội')
    .replace(/mẹ của cha/g, 'bà nội')
    .replace(/cha của mẹ/g, 'ông ngoại')
    .replace(/mẹ của mẹ/g, 'bà ngoại');
  if (value.startsWith('phối ngẫu'))
    value = value.replace(
      /^phối ngẫu/,
      target?.gender === 'FEMALE' ? 'vợ' : target?.gender === 'MALE' ? 'chồng' : 'người kết hôn',
    );
  value = value.replace(' (quan hệ lịch sử)', ' (theo quan hệ trước đây)');
  return value;
}

export const missingFactTexts: Record<string, string> = {
  COUSIN_ORDER_POLICY_REQUIRED:
    'Chưa phân biệt được anh/chị hay em họ. Quản trị viên có thể chọn cách xưng hô theo tuổi trong Cài đặt dòng họ.',
  SIBLING_ORDER_UNAVAILABLE: 'Chưa ghi thứ tự anh chị em nên chưa phân biệt được anh/chị hay em.',
  PARENT_SIBLING_ORDER_UNAVAILABLE:
    'Chưa rõ thứ tự giữa cha/mẹ và anh chị em của họ nên chưa phân biệt được bác hay chú, cô, dì.',
  ORDER_CONFLICT: 'Thứ tự anh chị em đã ghi đang mâu thuẫn, cần quản trị viên kiểm tra lại.',
  ORDER_PROOFS_TRUNCATED: 'Có rất nhiều đường liên hệ nên thứ tự có thể chưa đầy đủ.',
  ASSERTION_WITHOUT_PARENT_PATH:
    'Quan hệ được ghi nhận trực tiếp, chưa có chuỗi cha mẹ cụ thể đi kèm.',
  OTHER_PARENT_NOT_AVAILABLE:
    'Chưa ghi người cha/mẹ còn lại nên chưa rõ là anh chị em ruột hay cùng cha/mẹ khác.',
};

export type KinshipPathLike = {
  commonAncestorId?: number | null;
  fromMembers: number[];
  toMembers: number[];
};

/** One walk from the first person to the second: up to the common ancestor, then down. */
export function walkOf(path: KinshipPathLike): number[] {
  const { fromMembers: from, toMembers: to } = path;
  if (!from.length) return [...to].reverse();
  const meet = from.at(-1);
  if (to.at(-1) === meet) return [...from, ...to.slice(0, -1).reverse()];
  if (to[0] === meet) return [...from, ...to.slice(1)];
  return [...from, ...[...to].reverse()];
}

/** What the next person is to the previous one along the walk (“Cha”, “Con”, “Vợ”…). */
export function stepLabel(graph: Pick<BackendGraph, 'edges'>, from: BackendNode, to: BackendNode) {
  const edge = graph.edges.find(
    (item: BackendEdge) =>
      (item.fromMemberId === from.id && item.toMemberId === to.id) ||
      (item.fromMemberId === to.id && item.toMemberId === from.id),
  );
  if (!edge) return 'Liên kết';
  if (edge.type === 'PARENT_CHILD') {
    if (edge.fromMemberId === to.id)
      return edge.role === 'MOTHER' || (edge.role !== 'FATHER' && to.gender === 'FEMALE')
        ? 'Mẹ'
        : 'Cha';
    return to.gender === 'FEMALE' ? 'Con gái' : to.gender === 'MALE' ? 'Con trai' : 'Con';
  }
  if (edge.type === 'SPOUSE' || edge.type === 'PARTNER')
    return edge.type === 'PARTNER'
      ? 'Bạn đời'
      : to.gender === 'FEMALE'
        ? 'Vợ'
        : to.gender === 'MALE'
          ? 'Chồng'
          : 'Người kết hôn (chưa rõ giới tính)';
  return 'Liên kết';
}

/** Descendant levels below an anchor along parent→child links (0 = the anchor). */
export function descendantLevels(graph: Pick<BackendGraph, 'edges'>, anchorId: number) {
  const children = new Map<number, number[]>();
  for (const edge of graph.edges)
    if (edge.type === 'PARENT_CHILD' && edge.fromMemberId !== edge.toMemberId)
      children.set(edge.fromMemberId, [
        ...(children.get(edge.fromMemberId) ?? []),
        edge.toMemberId,
      ]);
  const levels = new Map([[anchorId, 0]]);
  const queue = [anchorId];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const id = queue[cursor]!;
    for (const child of children.get(id) ?? [])
      if (!levels.has(child)) {
        levels.set(child, levels.get(id)! + 1);
        queue.push(child);
      }
  }
  return levels;
}

/** The parent→child chain from an anchor down to one descendant, or [] when there is none. */
export function descentPath(
  graph: Pick<BackendGraph, 'edges'>,
  anchorId: number,
  targetId: number,
) {
  const children = new Map<number, number[]>();
  for (const edge of graph.edges)
    if (edge.type === 'PARENT_CHILD' && edge.fromMemberId !== edge.toMemberId)
      children.set(edge.fromMemberId, [
        ...(children.get(edge.fromMemberId) ?? []),
        edge.toMemberId,
      ]);
  const previous = new Map<number, number>();
  const seen = new Set([anchorId]);
  const queue = [anchorId];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const id = queue[cursor]!;
    if (id === targetId) break;
    for (const child of children.get(id) ?? [])
      if (!seen.has(child)) {
        seen.add(child);
        previous.set(child, id);
        queue.push(child);
      }
  }
  if (!seen.has(targetId)) return [];
  const chain = [targetId];
  while (chain[0] !== anchorId) chain.unshift(previous.get(chain[0]!)!);
  return chain;
}

export const relativeGeneration = (level: number | undefined) =>
  level === undefined ? 'Chưa xác định' : level === 0 ? 'Thế hệ gốc' : `Thế hệ +${level}`;
