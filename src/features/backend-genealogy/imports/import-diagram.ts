import {
  layoutBackendGraph,
  NODE_WIDTH,
  NODE_HEIGHT,
  type BackendEdge,
} from '@/features/backend-workspace/model';
import type { ImportRequest, ImportDiagramEdge } from './repository';

type Person = NonNullable<ImportRequest['manifest']>['sourcePeople'][number];
export function diagramSide(people: Person[], edges: ImportDiagramEdge[]) {
  const visible = people.filter((p) => !p.unavailable);
  const ids = new Set(visible.map((p) => p.id));
  const links: BackendEdge[] = edges
    .filter((e) => ids.has(e.fromMemberId) && ids.has(e.toMemberId))
    .map((e) => ({ ...e, version: 0 }));
  const graph = layoutBackendGraph({
    treeId: 1,
    version: 0,
    direction: 'FAMILY',
    depth: 0,
    completeness: 'SCOPE_COMPLETE',
    limitReached: false,
    hasMore: false,
    nodes: visible.map((p) => ({
      id: p.id,
      fullName: p.fullName || 'Chưa rõ tên',
      archived: false,
    })),
    edges: links,
  });
  const left = graph.nodes.length ? Math.min(...graph.nodes.map((p) => p.x)) : 0;
  const nodes = graph.nodes.map((p) => ({ ...p, x: p.x - left + 24, y: p.y }));
  return {
    nodes,
    edges: links,
    width: Math.max(280, ...nodes.map((p) => p.x + NODE_WIDTH + 24)),
    height: Math.max(220, ...nodes.map((p) => p.y + NODE_HEIGHT + 40)),
  };
}
export function importDiagram(
  item: ImportRequest,
  selection?: { sourceId: number; targetId: number },
) {
  const m = item.manifest;
  const target = diagramSide(m?.targetPeople ?? [], m?.targetEdges ?? []);
  const source = diagramSide(m?.sourcePeople ?? [], m?.sourceEdges ?? []);
  const a = target.nodes.find(
    (p) => p.node.id === (selection?.targetId ?? item.plan?.connection.targetId),
  );
  const b = source.nodes.find(
    (p) => p.node.id === (selection?.sourceId ?? item.plan?.connection.sourceId),
  );
  const delta = (a?.y ?? 0) - (b?.y ?? 0);
  const targetY = delta < 0 ? -delta : 0,
    sourceY = delta > 0 ? delta : 0;
  const gap = 220,
    sourceX = target.width + gap;
  return {
    target,
    source,
    targetY,
    sourceY,
    sourceX,
    width: sourceX + source.width,
    height: Math.max(target.height + targetY, source.height + sourceY),
    connection:
      a && b
        ? { x1: a.x + NODE_WIDTH, y: a.y + targetY + NODE_HEIGHT / 2, x2: sourceX + b.x }
        : null,
  };
}
