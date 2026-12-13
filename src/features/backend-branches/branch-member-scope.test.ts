import { describe, expect, it } from 'vitest';
import { branchMemberIds } from './branch-member-scope';
import type { FamilyBranch, BranchGraphResponse } from './model';
const branch: FamilyBranch = {
  id: 1,
  treeId: 3,
  version: 0,
  name: 'Chi',
  description: null,
  rootMemberId: 10,
  parentBranchId: null,
  status: 'ACTIVE',
  headUserId: 2,
  managementEnabled: true,
  leadershipVersion: 0,
};
const slice = {
  graph: {
    treeId: 3,
    nodes: [
      { id: 10, archived: true },
      { id: 11, archived: false },
      { id: 12, archived: false },
      { id: 13, archived: false },
      { id: 14, archived: false },
    ],
    edges: [
      { fromMemberId: 10, toMemberId: 11, type: 'PARENT_CHILD' },
      { fromMemberId: 11, toMemberId: 12, type: 'PARENT_CHILD' },
      { fromMemberId: 12, toMemberId: 13, type: 'PARENT_CHILD' },
      { fromMemberId: 11, toMemberId: 14, type: 'SPOUSE' },
    ],
  },
  branches: [],
} as unknown as BranchGraphResponse;
describe('branch edit candidates', () => {
  it('walks archived connectors but excludes their edits, nested branches and spouses', () => {
    expect([...branchMemberIds(slice, branch, [10, 12])]).toEqual([11]);
  });
  it('rejects graph from another tree', () => {
    expect(
      branchMemberIds({ ...slice, graph: { ...slice.graph, treeId: 4 } }, branch, []).size,
    ).toBe(0);
  });
});
