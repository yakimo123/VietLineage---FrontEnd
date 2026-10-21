import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';

export type LineageSide = 'paternal' | 'maternal';

/**
 * The recorded line above one person: bên nội follows fathers; bên ngoại takes the mother and
 * then her fathers. Only biological PARENT_CHILD edges count; a parent recorded without a role
 * is used only when his or her gender identifies the side. Returns oldest ancestor first.
 */
export function traceLineage(
  graph: Pick<BackendGraph, 'nodes' | 'edges'>,
  memberId: number,
  side: LineageSide,
): { people: BackendNode[]; cyclic: boolean } {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const parents = new Map<number, BackendEdge[]>();
  for (const edge of graph.edges)
    if (edge.type === 'PARENT_CHILD' && (edge.kind ?? 'BIOLOGICAL') === 'BIOLOGICAL')
      parents.set(edge.toMemberId, [...(parents.get(edge.toMemberId) ?? []), edge]);
  const pick = (childId: number, role: 'FATHER' | 'MOTHER') => {
    const edges = parents.get(childId) ?? [];
    const explicit = edges.find((edge) => edge.role === role);
    if (explicit) return explicit.fromMemberId;
    const gender = role === 'FATHER' ? 'MALE' : 'FEMALE';
    const inferred = edges.filter(
      (edge) =>
        (edge.role ?? 'UNSPECIFIED') === 'UNSPECIFIED' &&
        byId.get(edge.fromMemberId)?.gender === gender,
    );
    return inferred.length === 1 ? inferred[0]!.fromMemberId : undefined;
  };
  const start = byId.get(memberId);
  if (!start) return { people: [], cyclic: false };
  const chain = [start];
  const seen = new Set([memberId]);
  let current: number | undefined = memberId;
  let first = true;
  let cyclic = false;
  while (current !== undefined && chain.length < 40) {
    const next: number | undefined = pick(
      current,
      side === 'maternal' && first ? 'MOTHER' : 'FATHER',
    );
    first = false;
    if (next === undefined || !byId.has(next)) break;
    if (seen.has(next)) {
      cyclic = true;
      break;
    }
    seen.add(next);
    chain.push(byId.get(next)!);
    current = next;
  }
  return { people: chain.reverse(), cyclic };
}

/** “1918 – 1989”, “Sinh năm 1972”, “Chưa rõ năm sinh” — from graph facts only. */
export function lifeYears(node: BackendNode): string {
  const year = (value?: string | null) => (value ? value.slice(0, 4) : null);
  const birth =
    node.birthYear != null
      ? String(node.birthYear)
      : year(node.earliestBirth) && year(node.earliestBirth) === year(node.latestBirth)
        ? year(node.earliestBirth)
        : null;
  const death =
    year(node.earliestDeath) && year(node.earliestDeath) === year(node.latestDeath)
      ? year(node.earliestDeath)
      : null;
  if (node.lifeStatus === 'DECEASED') return `${birth ?? '?'} – ${death ?? '?'}`;
  return birth ? `Sinh năm ${birth}` : 'Chưa rõ năm sinh';
}
