import { describe, expect, it } from 'vitest';
import { branchTrail, readTreeScope, treeScopeKey, writeTreeScope } from './tree-scope';
import { familyBranchSchema, branchGraphResponseSchema } from '@/features/backend-branches/model';
import {
  createBranchCanvasState,
  projectBranchCanvas,
} from '@/features/backend-branches/branch-graph-state';
const branch = (id: number, parentBranchId: number | null) =>
  familyBranchSchema.parse({
    id,
    treeId: 3,
    version: 0,
    name: `Chi ${id}`,
    rootMemberId: id,
    parentBranchId,
    status: 'ACTIVE',
  });
describe('tree reading scopes', () => {
  it.each([
    'scopeBranch=-1',
    'scopeRoot=0',
    'scopeRoot=1.5',
    'scopeRoot=1e3',
    'scopeBranch=9007199254740992',
    'scopeRoot=2&scopeBranch=3',
  ])('does not request an invalid or ambiguous scope: %s', (query) => {
    expect(readTreeScope(new URLSearchParams(query))).toEqual({ kind: 'overview' });
  });
  it('round-trips a subtree link without dragging another focus or detail drawer into it', () => {
    const params = writeTreeScope(
      new URLSearchParams('treeId=3&clanId=1&scopeBranch=14&focus=99&branchId=14&panel=branches'),
      { kind: 'member', id: 130 },
    );
    expect(readTreeScope(params)).toEqual({ kind: 'member', id: 130 });
    expect(params.get('treeId')).toBe('3');
    expect(params.get('focus')).toBeNull();
    expect(params.get('scopeBranch')).toBeNull();
    expect(params.get('branchId')).toBeNull();
    expect(treeScopeKey(readTreeScope(params))).toBe('member:130');
  });
  it('shows only readable metadata ancestors and terminates malformed cycles', () => {
    expect(branchTrail([branch(2, 1), branch(3, 2)], 3).map((b) => b.id)).toEqual([2, 3]);
    expect(branchTrail([branch(2, 3), branch(3, 2)], 3)).toHaveLength(2);
    expect(branchTrail([branch(2, null)], 99)).toEqual([]);
  });
  it('keeps the selected branch base open while nested branches remain collapsed', () => {
    const response = branchGraphResponseSchema.parse({
      branchId: 14,
      graph: {
        direction: 'DESCENDANTS',
        depth: 2,
        limitReached: false,
        hasMore: true,
        completeness: 'SCOPE_COMPLETE',
        treeId: 3,
        version: 1,
        nodes: [1, 2, 3].map((id) => ({
          id,
          fullName: `Person ${id}`,
          gender: 'MALE',
          lifeStatus: 'ALIVE',
          birthYear: null,
          earliestBirth: null,
          latestBirth: null,
          earliestDeath: null,
          latestDeath: null,
          archived: false,
          mergedIntoId: null,
          avatarUrl: null,
        })),
        edges: [
          {
            id: 1,
            version: 0,
            fromMemberId: 1,
            toMemberId: 2,
            type: 'PARENT_CHILD',
            kind: 'BIOLOGICAL',
            role: 'FATHER',
          },
          {
            id: 2,
            version: 0,
            fromMemberId: 2,
            toMemberId: 3,
            type: 'PARENT_CHILD',
            kind: 'BIOLOGICAL',
            role: 'FATHER',
          },
        ],
      },
      branches: [
        {
          branchId: 14,
          version: 0,
          name: 'Chi cả',
          rootMemberId: 1,
          parentBranchId: null,
          collapsed: false,
          expandable: false,
        },
        {
          branchId: 15,
          version: 0,
          name: 'Chi con',
          rootMemberId: 2,
          parentBranchId: 14,
          collapsed: true,
          expandable: true,
        },
      ],
    });
    const view = projectBranchCanvas(createBranchCanvasState(3, response));
    expect(view.graph.nodes.map((p) => p.id)).toEqual([1, 2]);
    expect(view.markersByBranch.get(14)).toMatchObject({ isOpen: true, canCollapse: false });
    expect(view.markersByBranch.get(15)).toMatchObject({ isOpen: false, canExpand: true });
  });
});
