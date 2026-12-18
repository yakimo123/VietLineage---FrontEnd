import type { BackendGraph } from '@/features/backend-workspace/model';
import { familyOf } from './family-layout';

type FamilyRead = {
  data: BackendGraph | undefined;
  isError: boolean;
  isPaused: boolean;
};

export function completeFamilySource(graph: BackendGraph | undefined, memberId: number) {
  if (
    graph &&
    !graph.limitReached &&
    !graph.hasMore &&
    graph.completeness === 'SCOPE_COMPLETE' &&
    graph.nodes.some((node) => node.id === memberId)
  )
    return graph;
}

export function panelFamily(memberId: number, whole: BackendGraph | undefined, read: FamilyRead) {
  if (whole) return { status: 'ready', family: familyOf(whole, memberId) } as const;
  if (read.isError || (read.isPaused && !read.data)) return { status: 'error' } as const;
  if (!read.data) return { status: 'loading' } as const;
  if (
    (read.data.focusMemberId != null && read.data.focusMemberId !== memberId) ||
    !read.data.nodes.some((node) => node.id === memberId)
  )
    return { status: 'error' } as const;
  return {
    status: read.data.limitReached ? 'limited' : 'ready',
    family: familyOf(read.data, memberId),
  } as const;
}
