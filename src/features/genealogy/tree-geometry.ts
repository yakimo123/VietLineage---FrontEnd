import type { Member } from '@/features/members/types';

/** Unscaled coordinates relative to the tree surface, not to the scroll viewport. */
export interface TreeCardBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TreeMarriage {
  id: string;
  memberIds: [string, string];
  path: string;
  midpoint: { x: number; y: number };
}

export interface TreeLineage {
  id: string;
  parentIds: string[];
  trunk: string;
  children: { memberId: string; path: string }[];
}

const number = (value: number) => Math.round(value * 1000) / 1000;
const point = (x: number, y: number) => `${number(x)} ${number(y)}`;
const center = (box: TreeCardBox) => box.left + box.width / 2;

/**
 * Derive connectors from measured cards and the recorded parent IDs. A spouse is
 * never silently treated as a child's parent. The union port is only used when
 * BOTH recorded parents are the displayed pair; one-parent records use that
 * individual card's bottom port. Child ports always belong to the child card,
 * never to the centre of that child's household/subtree.
 */
export function buildTreeGeometry(
  members: Member[],
  cards: ReadonlyMap<string, TreeCardBox>,
  households: readonly [string, string][],
): { marriages: TreeMarriage[]; lineages: TreeLineage[]; unplacedRelationships: number } {
  const byId = new Map(members.map((member) => [member.id, member]));
  const marriages: TreeMarriage[] = [];
  const unionByParents = new Map<string, TreeMarriage>();
  for (const ids of households) {
    const first = cards.get(ids[0]);
    const second = cards.get(ids[1]);
    if (!first || !second) continue;
    const [left, right] = first.left < second.left ? [first, second] : [second, first];
    const start = left.left + left.width;
    const end = right.left;
    const y = (first.top + first.height / 2 + second.top + second.height / 2) / 2;
    const marriage: TreeMarriage = {
      id: [...ids].sort().join(':'),
      memberIds: ids,
      path: `M ${point(start, y - 2)} H ${number(end)} M ${point(start, y + 2)} H ${number(end)}`,
      midpoint: { x: (start + end) / 2, y },
    };
    marriages.push(marriage);
    unionByParents.set(marriage.id, marriage);
  }

  const groups = new Map<string, { parentIds: string[]; childIds: string[] }>();
  for (const member of members) {
    const parentIds = [...new Set([member.fatherId, member.motherId])]
      .filter((id): id is string => Boolean(id && id !== member.id && byId.has(id)))
      .sort();
    if (!parentIds.length) continue;
    const id = parentIds.join(':');
    const group = groups.get(id) ?? { parentIds, childIds: [] };
    group.childIds.push(member.id);
    groups.set(id, group);
  }

  const lineages: TreeLineage[] = [];
  let unplacedRelationships = 0;
  for (const [id, group] of groups) {
    const parentCards = group.parentIds.map((parentId) => cards.get(parentId));
    if (parentCards.some((card) => !card)) {
      unplacedRelationships += group.childIds.length;
      continue;
    }
    const parents = parentCards as TreeCardBox[];
    const bottom = Math.max(...parents.map((card) => card.top + card.height));
    const children = group.childIds.flatMap((memberId) => {
      const card = cards.get(memberId);
      // Cycles or two ancestor families can require a graph rather than this
      // once-per-member hierarchy. Do not draw a misleading line through cards.
      if (!card || card.top <= bottom) {
        unplacedRelationships += 1;
        return [];
      }
      return [{ memberId, card }];
    });
    if (!children.length) continue;
    const busY = bottom + (Math.min(...children.map(({ card }) => card.top)) - bottom) / 2;
    const union = unionByParents.get(id);
    const sources = union
      ? [union.midpoint]
      : parents.map((card) => ({ x: center(card), y: card.top + card.height }));
    const xs = [...sources.map(({ x }) => x), ...children.map(({ card }) => center(card))];
    lineages.push({
      id,
      parentIds: group.parentIds,
      trunk: `${sources.map(({ x, y }) => `M ${point(x, y)} V ${number(busY)}`).join(' ')} M ${point(Math.min(...xs), busY)} H ${number(Math.max(...xs))}`,
      children: children.map(({ memberId, card }) => ({
        memberId,
        path: `M ${point(center(card), busY)} V ${number(card.top)}`,
      })),
    });
  }
  return { marriages, lineages, unplacedRelationships };
}
