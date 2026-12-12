import type { FamilyBranch } from '@/features/backend-branches/model';

export type TreeReadingScope = { kind: 'overview' } | { kind: 'branch' | 'member'; id: number };

export function readTreeScope(params: URLSearchParams): TreeReadingScope {
  const branch = params.get('scopeBranch');
  const root = params.get('scopeRoot');
  if ((branch !== null && root !== null) || (branch === null && root === null))
    return { kind: 'overview' };
  const value = branch ?? root;
  if (!value || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
    return { kind: 'overview' };
  return { kind: branch !== null ? 'branch' : 'member', id: Number(value) };
}

export function treeScopeKey(scope: TreeReadingScope): string {
  return scope.kind === 'overview' ? 'overview' : `${scope.kind}:${scope.id}`;
}

export function writeTreeScope(params: URLSearchParams, scope: TreeReadingScope): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of ['scopeBranch', 'scopeRoot', 'focus', 'branchId', 'panel', 'saved'])
    next.delete(key);
  next.set('view', 'branches');
  if (scope.kind !== 'overview')
    next.set(scope.kind === 'branch' ? 'scopeBranch' : 'scopeRoot', String(scope.id));
  return next;
}

/** Metadata hierarchy only. Never use this trail to draw biological parent-child edges. */
export function branchTrail(branches: readonly FamilyBranch[], id: number): FamilyBranch[] {
  const byId = new Map(branches.map((branch) => [branch.id, branch]));
  const trail: FamilyBranch[] = [];
  const visited = new Set<number>();
  let current = byId.get(id);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    trail.unshift(current);
    current = current.parentBranchId === null ? undefined : byId.get(current.parentBranchId);
  }
  return trail;
}
