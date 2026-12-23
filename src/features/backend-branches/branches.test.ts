import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import {
  applyExpandedBranchSlice,
  applyMemberExpansionSlice,
  applyRootPageSlice,
  collapseBranchSlice,
  createBranchCanvasState,
  projectBranchCanvas,
} from './branch-graph-state';
import {
  branchGraphResponseSchema,
  buildCreateBranchPayload,
  buildPatchBranchPayload,
  type BranchGraphResponse,
  type FamilyBranch,
} from './model';
import { branchesRepository } from './repository';

const person = (id: number, fullName: string): BackendNode => ({
  id,
  fullName,
  gender: 'MALE',
  lifeStatus: 'ALIVE',
  birthYear: 1960,
  earliestBirth: null,
  latestBirth: null,
  earliestDeath: null,
  latestDeath: null,
  archived: false,
  mergedIntoId: null,
  avatarUrl: null,
});

const parentEdge = (id: number, fromMemberId: number, toMemberId: number): BackendEdge => ({
  id,
  version: 0,
  fromMemberId,
  toMemberId,
  type: 'PARENT_CHILD',
  kind: 'BIOLOGICAL',
  role: 'FATHER',
  partnershipState: null,
  episode: null,
  assertedGenerations: null,
  validFrom: null,
  validUntil: null,
});

describe('branch payload builders & three-version separation', () => {
  it('builds strict POST create payload without read-only or version fields', () => {
    const payload = buildCreateBranchPayload({
      name: '  Chi cả  ',
      description: '   ',
      rootMemberId: 120,
      parentBranchId: null,
    });
    expect(payload).toEqual({
      name: 'Chi cả',
      description: null,
      rootMemberId: 120,
      parentBranchId: null,
    });
    expect(Object.keys(payload)).toEqual(['name', 'description', 'rootMemberId', 'parentBranchId']);
  });

  it('builds minimal PATCH diff using branch.version (never leadershipVersion) and explicit nulls', () => {
    const original: FamilyBranch = {
      id: 14,
      treeId: 7,
      version: 3,
      name: 'Chi cả',
      description: 'Ghi chú cũ',
      rootMemberId: 120,
      parentBranchId: null,
      status: 'ACTIVE',
      headUserId: 89,
      leadershipVersion: 9,
    };

    const { payload, hasChanges } = buildPatchBranchPayload(original, {
      name: 'Chi trưởng',
      description: null,
      rootMemberId: 120,
      parentBranchId: 12,
    });

    expect(hasChanges).toBe(true);
    expect(payload).toEqual({
      expectedVersion: 3,
      name: 'Chi trưởng',
      description: null,
      parentBranchId: 12,
    });
    expect('headUserId' in payload).toBe(false);
    expect('leadershipVersion' in payload).toBe(false);
    expect('rootMemberId' in payload).toBe(false);

    expect(() =>
      buildPatchBranchPayload(original, {
        name: 'Chi cả',
        description: 'Ghi chú cũ',
        rootMemberId: 120,
        parentBranchId: 14,
      }),
    ).toThrow(/tự chọn chính mình/);
  });
});

describe('branch-graph slice state machine', () => {
  const overview: BranchGraphResponse = {
    branchId: null,
    branchVersion: null,
    graph: {
      treeId: 7,
      version: 25,
      focusMemberId: null,
      direction: 'DESCENDANTS',
      depth: 5,
      nodes: [person(100, 'Cụ Tổ'), person(120, 'Ông A'), person(200, 'Ông B')],
      edges: [parentEdge(901, 100, 120), parentEdge(910, 100, 200)],
      limitReached: false,
      hasMore: true,
      completeness: 'SCOPE_COMPLETE',
    },
    branches: [
      {
        branchId: 14,
        version: 3,
        name: 'Chi cả',
        rootMemberId: 120,
        parentBranchId: null,
        collapsed: true,
        expandable: true,
      },
      {
        branchId: 16,
        version: 1,
        name: 'Chi hai',
        rootMemberId: 200,
        parentBranchId: null,
        collapsed: true,
        expandable: true,
      },
    ],
    continuations: [],
    nextRootAfterId: null,
    expansion: null,
  };

  const slice14: BranchGraphResponse = {
    branchId: 14,
    branchVersion: 3,
    graph: {
      treeId: 7,
      version: 25,
      focusMemberId: 120,
      direction: 'DESCENDANTS',
      depth: 2,
      nodes: [person(120, 'Ông A'), person(130, 'Con ông A')],
      edges: [parentEdge(902, 120, 130)],
      limitReached: false,
      hasMore: true,
      completeness: 'SCOPE_COMPLETE',
    },
    branches: [
      {
        branchId: 14,
        version: 3,
        name: 'Chi cả',
        rootMemberId: 120,
        parentBranchId: null,
        collapsed: false,
        expandable: false,
      },
      {
        // Stopped at another ACTIVE branch even without parentBranchId metadata!
        branchId: 15,
        version: 0,
        name: 'Nhánh con',
        rootMemberId: 130,
        parentBranchId: null,
        collapsed: true,
        expandable: true,
      },
    ],
    continuations: [],
    nextRootAfterId: null,
    expansion: null,
  };

  it('removes old child and partner load buttons when an opened branch contains both relationships', () => {
    const state = createBranchCanvasState(7, {
      ...overview,
      continuations: [
        { memberId: 120, childrenAfterRelationshipId: 0, partnersAfterRelationshipId: 0 },
      ],
    });
    expect(projectBranchCanvas(state).continuationsByMember.get(120)).toMatchObject({
      childrenAfterRelationshipId: 0,
      partnersAfterRelationshipId: 0,
    });
    const spouse: BackendEdge = {
      ...parentEdge(903, 120, 121),
      type: 'SPOUSE',
      kind: null,
      role: null,
      partnershipState: 'ACTIVE',
    };
    const opened = applyExpandedBranchSlice(state, 14, null, {
      ...slice14,
      graph: {
        ...slice14.graph,
        nodes: [...slice14.graph.nodes, person(121, 'Phối ngẫu')],
        edges: [...slice14.graph.edges, spouse],
      },
    });
    if (opened.kind !== 'applied') throw new Error(opened.kind);
    expect(projectBranchCanvas(opened.state).continuationsByMember.has(120)).toBe(false);
    const collapsed = collapseBranchSlice(opened.state, 14);
    expect(projectBranchCanvas(collapsed.state).continuationsByMember.get(120)).toMatchObject({
      childrenAfterRelationshipId: 0,
      partnersAfterRelationshipId: 0,
    });
  });

  it('keeps the shared child as a connector when a visible spouse belongs to a collapsed branch', () => {
    const spouse: BackendEdge = {
      ...parentEdge(904, 130, 121),
      type: 'SPOUSE',
      kind: null,
      role: null,
      partnershipState: 'ACTIVE',
    };
    const state = createBranchCanvasState(7, {
      ...overview,
      graph: {
        ...overview.graph,
        nodes: [...overview.graph.nodes, person(130, 'Người con'), person(121, 'Phối ngẫu')],
        edges: [
          ...overview.graph.edges,
          parentEdge(902, 120, 130),
          parentEdge(903, 200, 130),
          spouse,
        ],
      },
    });
    const folded = projectBranchCanvas(state);
    expect(folded.graph.nodes.map((node) => node.id)).not.toContain(130);
    const projected = projectBranchCanvas(state, 121);
    expect(projected.graph.nodes.map((node) => node.id)).toContain(130);
    expect(projected.graph.edges.map((edge) => edge.id)).toEqual(
      expect.arrayContaining([902, 903, 904]),
    );
    expect(projected.markersByBranch.get(14)?.isOpen).toBe(false);
  });

  it('hides descendants reached through a co-parent until their named branch opens', () => {
    const graph = {
      ...overview.graph,
      nodes: [...overview.graph.nodes, person(130, 'Con ông A'), person(201, 'Con ông B')],
      edges: [...overview.graph.edges, parentEdge(902, 120, 130), parentEdge(911, 200, 201)],
    };
    const state = createBranchCanvasState(7, {
      ...overview,
      graph,
      branches: overview.branches.map((marker) => ({ ...marker, expandable: false })),
    });
    const closed = projectBranchCanvas(state);
    expect(closed.graph.nodes.map((node) => node.id)).toEqual([100, 120, 200]);
    expect(closed.markersByBranch.get(14)?.canExpand).toBe(true);
    const result = applyExpandedBranchSlice(state, 14, null, slice14);
    if (result.kind !== 'applied') throw new Error(result.kind);
    const opened = projectBranchCanvas(result.state);
    expect(opened.graph.nodes.map((node) => node.id)).toEqual([100, 120, 200, 130]);
    expect(opened.graph.edges.some((edge) => edge.toMemberId === 201)).toBe(false);
  });

  const slice15: BranchGraphResponse = {
    branchId: 15,
    branchVersion: 0,
    graph: {
      treeId: 7,
      version: 25,
      focusMemberId: 130,
      direction: 'DESCENDANTS',
      depth: 2,
      nodes: [person(130, 'Con ông A'), person(140, 'Cháu ông A')],
      edges: [parentEdge(903, 130, 140)],
      limitReached: false,
      hasMore: false,
      completeness: 'SCOPE_COMPLETE',
    },
    branches: [
      {
        branchId: 15,
        version: 0,
        name: 'Nhánh con',
        rootMemberId: 130,
        parentBranchId: null,
        collapsed: false,
        expandable: false,
      },
    ],
    continuations: [],
    nextRootAfterId: null,
    expansion: null,
  };

  it('merges nested slices by ID, keeps canCollapse=true when expandable=false, and cascades collapse via openedFrom', () => {
    let state = createBranchCanvasState(7, overview);
    const first = applyExpandedBranchSlice(state, 14, null, slice14);
    expect(first.kind).toBe('applied');
    if (first.kind !== 'applied') return;
    state = first.state;

    let projected = projectBranchCanvas(state);
    expect(projected.graph.nodes.map((n) => n.id)).toEqual([100, 120, 200, 130]);
    expect(projected.graph.edges.map((e) => e.id)).toEqual([901, 910, 902]);
    // Even though slice14 has expandable=false on branch 14 and overview has collapsed=true, UI keeps it open & collapsible!
    expect(projected.markersByBranch.get(14)).toMatchObject({
      isOpen: true,
      canCollapse: true,
      canExpand: false,
    });
    expect(projected.markersByBranch.get(15)).toMatchObject({
      isOpen: false,
      canExpand: true,
      sourceSliceId: 14,
    });

    const second = applyExpandedBranchSlice(state, 15, 14, slice15);
    expect(second.kind).toBe('applied');
    if (second.kind !== 'applied') return;
    state = second.state;

    projected = projectBranchCanvas(state);
    expect(projected.graph.nodes.map((n) => n.id)).toEqual([100, 120, 200, 130, 140]);
    expect(projected.openBranchIds).toEqual([14, 15]);

    // Collapsing parent slice 14 also removes nested slice 15 (even though parentBranchId was null), while keeping overview node 120!
    const collapsed = collapseBranchSlice(state, 14);
    expect(collapsed.removedBranchIds.sort((a, b) => a - b)).toEqual([14, 15]);
    projected = projectBranchCanvas(collapsed.state);
    expect(projected.graph.nodes.map((n) => n.id)).toEqual([100, 120, 200]);
    expect(projected.openBranchIds).toEqual([]);
    expect(projected.markersByBranch.get(14)?.isOpen).toBe(false);
    expect(projected.markersByBranch.get(14)?.canExpand).toBe(true);
  });

  it('rejects slices from a different graph.version or a parent slice that was already collapsed', () => {
    const state = createBranchCanvasState(7, overview);
    const staleVersionSlice: BranchGraphResponse = {
      ...slice14,
      graph: { ...slice14.graph, version: 26 },
    };
    expect(applyExpandedBranchSlice(state, 14, null, staleVersionSlice)).toEqual({
      kind: 'version-mismatch',
      expectedVersion: 25,
      receivedVersion: 26,
    });

    // Branch 14 is not open in `state`, so a late child slice openedFrom=14 is ignored
    expect(applyExpandedBranchSlice(state, 15, 14, slice15)).toEqual({
      kind: 'parent-closed',
    });
  });

  it('supports cursor 0, multi-page member continuation without losing edges or resurrecting exhausted cursors, missing second-parent edges, and root cursor pagination', () => {
    const spouseEdge = (id: number, fromMemberId: number, toMemberId: number): BackendEdge => ({
      id,
      version: 0,
      fromMemberId,
      toMemberId,
      type: 'SPOUSE',
      kind: null,
      role: null,
      partnershipState: 'ACTIVE',
      episode: null,
      assertedGenerations: null,
      validFrom: null,
      validUntil: null,
    });

    const baseOverview: BranchGraphResponse = {
      ...overview,
      continuations: [
        // Cursor 0 is valid and must NEVER be treated as falsy!
        {
          memberId: 100,
          childrenAfterRelationshipId: 0,
          partnersAfterRelationshipId: 0,
        },
        {
          memberId: 120,
          childrenAfterRelationshipId: null,
          partnersAfterRelationshipId: 50,
        },
      ],
      nextRootAfterId: 250,
    };

    let state = createBranchCanvasState(7, baseOverview);
    let projected = projectBranchCanvas(state);
    expect(projected.continuationsByMember.get(100)).toMatchObject({
      childrenAfterRelationshipId: 0,
      partnersAfterRelationshipId: 0,
    });
    expect(projected.nextRootAfterId).toBe(250);

    // Page 1 of member 100 CHILDREN starting at cursor 0 -> advances to 915
    const page1Children: BranchGraphResponse = {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 25,
        focusMemberId: 100,
        direction: 'DESCENDANTS',
        depth: 1,
        nodes: [person(100, 'Cụ Tổ'), person(201, 'Con Thứ Ba')],
        edges: [parentEdge(915, 100, 201)],
        limitReached: false,
        hasMore: true,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [],
      continuations: [
        { memberId: 100, childrenAfterRelationshipId: 915, partnersAfterRelationshipId: 0 },
        { memberId: 201, childrenAfterRelationshipId: 950, partnersAfterRelationshipId: null },
      ],
      nextRootAfterId: null,
      expansion: {
        memberId: 100,
        kind: 'CHILDREN',
        afterRelationshipId: 0,
        nextAfterRelationshipId: 915,
      },
    };
    const r1 = applyMemberExpansionSlice(state, 100, 'CHILDREN', 0, null, page1Children);
    expect(r1.kind).toBe('applied');
    if (r1.kind !== 'applied') return;
    state = r1.state;

    projected = projectBranchCanvas(state);
    expect(projected.continuationsByMember.get(100)?.childrenAfterRelationshipId).toBe(915);
    expect(projected.continuationsByMember.get(100)?.partnersAfterRelationshipId).toBe(0);
    expect(projected.continuationsByMember.get(201)?.childrenAfterRelationshipId).toBe(950);

    // Page 2 of member 100 CHILDREN starting at cursor 915 -> finishes with null (old overview cursor 0 must NOT come back!)
    const page2Children: BranchGraphResponse = {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 25,
        focusMemberId: 100,
        direction: 'DESCENDANTS',
        depth: 1,
        nodes: [person(100, 'Cụ Tổ'), person(202, 'Con Thứ Tư')],
        edges: [parentEdge(916, 100, 202)],
        limitReached: false,
        hasMore: false,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [],
      continuations: [],
      nextRootAfterId: null,
      expansion: {
        memberId: 100,
        kind: 'CHILDREN',
        afterRelationshipId: 915,
        nextAfterRelationshipId: null,
      },
    };
    const r2 = applyMemberExpansionSlice(state, 100, 'CHILDREN', 915, null, page2Children);
    expect(r2.kind).toBe('applied');
    if (r2.kind !== 'applied') return;
    state = r2.state;

    projected = projectBranchCanvas(state);
    // Both page 1 (edge 915 -> node 201) and page 2 (edge 916 -> node 202) are retained without duplicating node 100!
    expect(projected.graph.nodes.filter((n) => n.id === 100)).toHaveLength(1);
    expect(projected.graph.edges.map((e) => e.id)).toEqual(
      expect.arrayContaining([901, 910, 915, 916]),
    );
    // CHILDREN cursor for 100 is now exhausted (null), while PARTNERS (0) and child 201's CHILDREN (950) remain intact!
    expect(projected.continuationsByMember.get(100)?.childrenAfterRelationshipId).toBeNull();
    expect(projected.continuationsByMember.get(100)?.partnersAfterRelationshipId).toBe(0);
    expect(projected.continuationsByMember.get(201)?.childrenAfterRelationshipId).toBe(950);

    // Expand PARTNERS of 100 (cursor 0) bringing Cụ Bà (101), then CHILDREN of 101 bringing missing mother->120 edge (999)
    const partnersOf100: BranchGraphResponse = {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 25,
        focusMemberId: 100,
        direction: 'DESCENDANTS',
        depth: 1,
        nodes: [person(100, 'Cụ Tổ'), person(101, 'Cụ Bà')],
        edges: [spouseEdge(920, 100, 101)],
        limitReached: false,
        hasMore: true,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [],
      continuations: [
        { memberId: 101, childrenAfterRelationshipId: 0, partnersAfterRelationshipId: null },
      ],
      nextRootAfterId: null,
      expansion: {
        memberId: 100,
        kind: 'PARTNERS',
        afterRelationshipId: 0,
        nextAfterRelationshipId: null,
      },
    };
    const r3 = applyMemberExpansionSlice(state, 100, 'PARTNERS', 0, null, partnersOf100);
    expect(r3.kind).toBe('applied');
    if (r3.kind !== 'applied') return;
    state = r3.state;

    const childrenOf101: BranchGraphResponse = {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 25,
        focusMemberId: 101,
        direction: 'DESCENDANTS',
        depth: 1,
        nodes: [person(101, 'Cụ Bà'), person(120, 'Ông A')],
        edges: [{ ...parentEdge(999, 101, 120), role: 'MOTHER' }],
        limitReached: false,
        hasMore: false,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [],
      continuations: [],
      nextRootAfterId: null,
      expansion: {
        memberId: 101,
        kind: 'CHILDREN',
        afterRelationshipId: 0,
        nextAfterRelationshipId: null,
      },
    };
    const r4 = applyMemberExpansionSlice(state, 101, 'CHILDREN', 0, null, childrenOf101);
    expect(r4.kind).toBe('applied');
    if (r4.kind !== 'applied') return;
    state = r4.state;

    // Disconnected root page via afterRootId=250
    const rootPage2: BranchGraphResponse = {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 25,
        focusMemberId: null,
        direction: 'DESCENDANTS',
        depth: 2,
        nodes: [person(300, 'Gốc Nhánh Rời')],
        edges: [],
        limitReached: false,
        hasMore: false,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [],
      continuations: [],
      nextRootAfterId: null,
      expansion: null,
    };
    const r5 = applyRootPageSlice(state, 250, rootPage2);
    expect(r5.kind).toBe('applied');
    if (r5.kind !== 'applied') return;
    state = r5.state;

    projected = projectBranchCanvas(state);
    expect(projected.graph.nodes.filter((n) => n.id === 120)).toHaveLength(1);
    expect(projected.graph.edges.map((e) => e.id)).toEqual(expect.arrayContaining([901, 920, 999]));
    expect(projected.graph.nodes.some((n) => n.id === 300)).toBe(true);
    expect(projected.nextRootAfterId).toBeNull();

    // Expand PARTNERS at branch root 120 does NOT mark branch 14 open, whereas CHILDREN at 120 with collapsed=false DOES mark branch 14 open & collapsible!
    const partnersAtBranchRoot: BranchGraphResponse = {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 25,
        focusMemberId: 120,
        direction: 'DESCENDANTS',
        depth: 1,
        nodes: [person(120, 'Ông A'), person(121, 'Bà A')],
        edges: [spouseEdge(930, 120, 121)],
        limitReached: false,
        hasMore: true,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [
        {
          branchId: 14,
          version: 3,
          name: 'Chi cả',
          rootMemberId: 120,
          parentBranchId: null,
          collapsed: true,
          expandable: true,
        },
      ],
      continuations: [],
      nextRootAfterId: null,
      expansion: {
        memberId: 120,
        kind: 'PARTNERS',
        afterRelationshipId: 50,
        nextAfterRelationshipId: null,
      },
    };
    const r6 = applyMemberExpansionSlice(state, 120, 'PARTNERS', 50, null, partnersAtBranchRoot);
    expect(r6.kind).toBe('applied');
    if (r6.kind !== 'applied') return;
    state = r6.state;
    expect(projectBranchCanvas(state).markersByBranch.get(14)?.isOpen).toBe(false);

    const childrenAtBranchRoot: BranchGraphResponse = {
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 25,
        focusMemberId: 120,
        direction: 'DESCENDANTS',
        depth: 1,
        nodes: [person(120, 'Ông A'), person(130, 'Con ông A')],
        edges: [parentEdge(902, 120, 130)],
        limitReached: false,
        hasMore: false,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [
        {
          branchId: 14,
          version: 3,
          name: 'Chi cả',
          rootMemberId: 120,
          parentBranchId: null,
          collapsed: false,
          expandable: false,
        },
      ],
      continuations: [],
      nextRootAfterId: null,
      expansion: {
        memberId: 120,
        kind: 'CHILDREN',
        afterRelationshipId: 0,
        nextAfterRelationshipId: null,
      },
    };
    const r7 = applyMemberExpansionSlice(state, 120, 'CHILDREN', 0, null, childrenAtBranchRoot);
    expect(r7.kind).toBe('applied');
    if (r7.kind !== 'applied') return;
    state = r7.state;
    expect(projectBranchCanvas(state).markersByBranch.get(14)).toMatchObject({
      isOpen: true,
      canCollapse: true,
    });
    const collapsed14 = collapseBranchSlice(state, 14);
    expect(projectBranchCanvas(collapsed14.state).markersByBranch.get(14)?.isOpen).toBe(false);
  });
});

describe('branchesRepository HTTP 201 envelope & query allowlists', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', '/api/v1');
  });

  afterEach(() => {
    endTokenSession();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('accepts HTTP 201 with envelope status=200 on create and sends only allowlisted query parameters', async () => {
    beginTokenSession({
      accessToken: 'test-jwt',
      refreshToken: 'test-refresh',
      tokenType: 'Bearer',
      expiresIn: 3600,
    });

    const requestedUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      requestedUrls.push(`${init?.method ?? 'GET'} ${url}`);

      if ((init?.method ?? 'GET') === 'POST' && url.endsWith('/family-trees/7/branches')) {
        // BE returns HTTP 201 while envelope.status is 200
        return new Response(
          JSON.stringify({
            status: 200,
            message: 'Success',
            data: {
              id: 14,
              treeId: 7,
              version: 0,
              name: 'Chi cả',
              description: null,
              rootMemberId: 120,
              parentBranchId: null,
              status: 'ACTIVE',
              headUserId: null,
              leadershipVersion: 0,
            },
          }),
          { status: 201 },
        );
      }

      if (url.includes('/family-trees/7/branches?')) {
        return new Response(
          JSON.stringify({
            status: 200,
            data: {
              content: [],
              pageNumber: 0,
              pageSize: 20,
              totalElements: 0,
              totalPages: 0,
              last: true,
            },
          }),
          { status: 200 },
        );
      }

      if (url.includes('/family-trees/7/branch-graph/members/130/expand?')) {
        return new Response(
          JSON.stringify({
            status: 200,
            data: {
              branchId: null,
              branchVersion: null,
              graph: {
                treeId: 7,
                version: 25,
                focusMemberId: 130,
                direction: 'DESCENDANTS',
                depth: 1,
                nodes: [person(130, 'Con ông A')],
                edges: [],
                limitReached: false,
                hasMore: false,
                completeness: 'SCOPE_COMPLETE',
              },
              branches: [],
              continuations: [],
              nextRootAfterId: null,
              expansion: {
                memberId: 130,
                kind: 'CHILDREN',
                afterRelationshipId: 0,
                nextAfterRelationshipId: null,
              },
            },
          }),
          { status: 200 },
        );
      }

      if (url.includes('/family-trees/7/branch-graph?')) {
        return new Response(
          JSON.stringify({
            status: 200,
            data: {
              branchId: null,
              branchVersion: null,
              graph: {
                treeId: 7,
                version: 25,
                focusMemberId: null,
                direction: 'DESCENDANTS',
                depth: 2,
                nodes: [],
                edges: [],
                limitReached: false,
                hasMore: false,
                completeness: 'SCOPE_COMPLETE',
              },
              branches: [],
              continuations: [],
              nextRootAfterId: null,
              expansion: null,
            },
          }),
          { status: 200 },
        );
      }

      throw new Error(`Unexpected fetch ${url}`);
    });

    const created = await branchesRepository.create(7, {
      name: 'Chi cả',
      rootMemberId: 120,
    });
    expect(created.id).toBe(14);
    expect(created.headUserId).toBeNull();

    await branchesRepository.list(7, { parentBranchId: null, page: 0, size: 20 });
    expect(requestedUrls[1]).toMatch(/\/family-trees\/7\/branches\?page=0&size=20$/);
    expect(requestedUrls[1]).not.toContain('parentBranchId');
    expect(requestedUrls[1]).not.toContain('sort');

    await expect(branchesRepository.list(7, { size: 101 })).rejects.toThrow(/1 đến 100/);

    await branchesRepository.expandMemberGraph(7, 130, {
      kind: 'CHILDREN',
      expectedVersion: 25,
      afterRelationshipId: 0,
      limit: 100,
    });
    expect(requestedUrls[2]).toMatch(
      /\/family-trees\/7\/branch-graph\/members\/130\/expand\?kind=CHILDREN&expectedVersion=25&afterRelationshipId=0&limit=100$/,
    );
    expect(requestedUrls[2]).not.toMatch(/depth|maxNodes|maxEdges|page|size/);

    await expect(
      branchesRepository.overviewGraph(7, {
        focusMemberId: 100,
        afterRootId: 200,
        expectedVersion: 25,
      }),
    ).rejects.toThrow(/nhánh gốc rời nhau/);
    await expect(branchesRepository.overviewGraph(7, { afterRootId: 200 })).rejects.toThrow(
      /phiên bản cây/,
    );

    await branchesRepository.overviewGraph(7, { afterRootId: 200, expectedVersion: 25 });
    expect(requestedUrls[3]).toMatch(
      /\/family-trees\/7\/branch-graph\?depth=2&maxNodes=200&maxEdges=400&expectedVersion=25&afterRootId=200$/,
    );
  });

  it('parses redacted archived connector nodes (null gender/lifeStatus/dates/avatar) and preserves parent-child edges and continuations without shortcutting to grandparents', () => {
    const parsed = branchGraphResponseSchema.parse({
      branchId: null,
      branchVersion: null,
      graph: {
        treeId: 7,
        version: 30,
        focusMemberId: null,
        direction: 'DESCENDANTS',
        depth: 2,
        nodes: [
          person(100, 'Cụ Tổ'),
          {
            id: 110,
            fullName: 'Hồ sơ đã lưu trữ',
            archived: true,
            gender: null,
            lifeStatus: null,
            birthYear: null,
            earliestBirth: null,
            latestBirth: null,
            earliestDeath: null,
            latestDeath: null,
            mergedIntoId: null,
            avatarUrl: null,
          },
          person(125, 'Cháu Đời Ba'),
        ],
        edges: [parentEdge(901, 100, 110), parentEdge(902, 110, 125)],
        limitReached: false,
        hasMore: true,
        completeness: 'SCOPE_COMPLETE',
      },
      branches: [],
      continuations: [
        {
          memberId: 110,
          childrenAfterRelationshipId: 902,
          partnersAfterRelationshipId: null,
        },
      ],
      nextRootAfterId: null,
      expansion: null,
    });

    const state = createBranchCanvasState(7, parsed);
    const projected = projectBranchCanvas(state);
    const connector = projected.graph.nodes.find((n) => n.id === 110);
    expect(connector).toMatchObject({
      id: 110,
      fullName: 'Hồ sơ đã lưu trữ',
      archived: true,
      gender: null,
      lifeStatus: null,
    });
    // Keeps exact parent->connector and connector->child edges; never synthesizes 100->125 or archives 125!
    expect(projected.graph.edges.map((e) => [e.fromMemberId, e.toMemberId])).toEqual([
      [100, 110],
      [110, 125],
    ]);
    expect(projected.graph.nodes.find((n) => n.id === 125)?.archived).toBe(false);
    expect(projected.continuationsByMember.get(110)?.childrenAfterRelationshipId).toBe(902);
  });
});
