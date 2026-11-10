import type { BackendGraph } from '@/features/backend-workspace/model';
import { layoutFamily, type FamilyLayout, type SiblingOrder } from '../family-layout';
import { scaleFamilyLayout } from '../tree-editor/tree-arrangement';

export type PrintSource = Pick<BackendGraph, 'nodes' | 'edges' | 'focusMemberId'>;

export function layoutForPrint(
  layout: FamilyLayout,
  source: PrintSource,
  orders: readonly SiblingOrder[],
  rowLimit: number,
  hideSpouses: boolean,
) {
  if (!rowLimit && !hideSpouses) return layout;
  const inRange = new Set(
    [...layout.people, ...layout.references]
      .filter(({ depth }) => !rowLimit || (depth !== undefined && depth < rowLimit))
      .map(({ node }) => node.id),
  );
  const children = new Set<number>();
  const spouses = new Set<number>();
  for (const edge of source.edges) {
    if (edge.type === 'PARENT_CHILD') children.add(edge.toMemberId);
    if (edge.type === 'SPOUSE' || edge.type === 'PARTNER') {
      spouses.add(edge.fromMemberId);
      spouses.add(edge.toMemberId);
    }
  }
  // A spouse who has their own line in the tree remains a member of that line.
  const kept = new Set(
    layout.people
      .filter(
        ({ node, householdLead }) =>
          inRange.has(node.id) &&
          (!hideSpouses ||
            householdLead ||
            children.has(node.id) ||
            !spouses.has(node.id) ||
            node.id === source.focusMemberId),
      )
      .map(({ node }) => node.id),
  );
  // A child of a spouse may belong to a different union. Keep a recorded parent
  // if hiding married-in partners would otherwise leave that child disconnected.
  if (hideSpouses) {
    const parentByChild = new Map<number, number>();
    const connected = new Set<number>();
    for (const edge of source.edges) {
      if (edge.type !== 'PARENT_CHILD' || !inRange.has(edge.fromMemberId)) continue;
      if (kept.has(edge.fromMemberId)) connected.add(edge.toMemberId);
      else if (!parentByChild.has(edge.toMemberId))
        parentByChild.set(edge.toMemberId, edge.fromMemberId);
    }
    for (const [child, parent] of parentByChild) {
      if (kept.has(child) && !connected.has(child)) kept.add(parent);
    }
  }
  return scaleFamilyLayout(
    layoutFamily(
      {
        nodes: source.nodes.filter((node) => kept.has(node.id)),
        edges: source.edges.filter(
          (edge) => kept.has(edge.fromMemberId) && kept.has(edge.toMemberId),
        ),
      },
      orders,
    ),
    layout.fontScale ?? 1,
  );
}
