import type { BackendGraph } from '@/features/backend-workspace/model';
import { familyOf } from '@/features/backend-genealogy/family-layout';
import { parentKindTexts, partnershipTexts } from './labels';

const honorific = (gender: string | null | undefined) =>
  gender === 'FEMALE' ? 'bà' : gender === 'MALE' ? 'ông' : '';

/**
 * One short line placing a person in the family, from recorded links only:
 * “Con ông Lê Đình Hòa”, “Con nuôi của bà Nguyễn Thị Mai”, “Vợ ông Lê Đình Thuận”.
 * Non-active partnership states come from the edge, never from inferred life dates.
 */
export function familyHint(
  graph: Pick<BackendGraph, 'nodes' | 'edges'>,
  memberId: number,
  founderId?: number,
): string | null {
  if (memberId === founderId) return 'Đời đầu tiên trong cây';
  const { parents, partners } = familyOf(graph, memberId);
  const parent =
    parents.find((item) => item.edge.role === 'FATHER') ??
    parents.find((item) => item.node.gender === 'MALE') ??
    parents[0];
  if (parent) {
    const title = honorific(parent.node.gender);
    const kind =
      parent.edge.kind && parent.edge.kind !== 'BIOLOGICAL'
        ? parentKindTexts[parent.edge.kind]
        : undefined;
    return `Con${kind ? ` ${kind} của` : ''} ${title ? `${title} ` : ''}${parent.node.fullName}`;
  }
  // Prefer an explicitly current link. Separation is recorded separately from endings;
  // an unknown state must not accidentally outrank a known active partnership.
  const partner =
    partners.find((item) => item.edge.partnershipState === 'ACTIVE') ??
    partners.find((item) => item.edge.partnershipState === 'SEPARATED') ??
    partners.find(
      (item) => item.edge.partnershipState == null || item.edge.partnershipState === 'UNKNOWN',
    ) ??
    partners[0];
  if (partner) {
    const self = graph.nodes.find((node) => node.id === memberId);
    const word =
      partner.edge.type === 'PARTNER'
        ? 'Bạn đời'
        : self?.gender === 'FEMALE'
          ? 'Vợ'
          : self?.gender === 'MALE'
            ? 'Chồng'
            : 'Vợ/chồng';
    const title = honorific(partner.node.gender);
    const state = partner.edge.partnershipState;
    const stateNote =
      state === 'ACTIVE'
        ? ''
        : state == null || state === 'UNKNOWN'
          ? 'Chưa rõ trạng thái'
          : partnershipTexts[state];
    return `${word} ${title ? `${title} ` : 'của '}${partner.node.fullName}${stateNote ? ` · ${stateNote}` : ''}`;
  }
  return null;
}
