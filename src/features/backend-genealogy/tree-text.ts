import type { BackendNode } from '@/features/backend-workspace/model';
import type { PlacedReference } from './family-layout';

export const lifeLabels: Record<BackendNode['lifeStatus'], string> = {
  ALIVE: 'Đang sống',
  DECEASED: 'Đã mất',
  UNKNOWN: 'Chưa rõ',
  MISSING: 'Mất tích',
};

/**
 * The status dot on a card: dark for living, grey for deceased. A missing or unknown status has
 * no dot; the caption spells it out instead (a dot would claim the person is living).
 */
export function statusDotClass(status: BackendNode['lifeStatus']) {
  if (status === 'DECEASED') return 'tree-status-deceased';
  return status === 'ALIVE' ? '' : null;
}

/**
 * Third line of a card, as on the Stitch tree: “Đời thứ 3”, with the life status spelled out
 * only when the dot cannot say it (missing, not known). Unnumbered people show their status.
 */
export function cardCaption(
  node: Pick<BackendNode, 'lifeStatus' | 'archived'>,
  generation: number | undefined,
) {
  const unclear = node.lifeStatus === 'UNKNOWN' || node.lifeStatus === 'MISSING';
  const parts = generation
    ? [`Đời thứ ${generation}`, unclear ? lifeLabels[node.lifeStatus] : null]
    : [lifeLabels[node.lifeStatus]];
  if (node.archived) parts.push('Lưu trữ');
  return parts.filter(Boolean).join(' · ');
}

/** Where the full card of a person shown again as a reference is: “Vợ của Trần Văn Bình”. */
export function referenceWhere({
  node,
  via,
  relation,
}: Pick<PlacedReference, 'node' | 'via' | 'relation'>) {
  if (!via) return 'Thẻ đầy đủ ở nhánh khác';
  if (relation === 'spouse')
    return `${node.gender === 'FEMALE' ? 'Vợ' : node.gender === 'MALE' ? 'Chồng' : 'Bạn đời'} của ${via.fullName}`;
  if (relation === 'parent') return `Con của ${via.fullName}`;
  return `Ở cạnh ${via.fullName}`;
}
