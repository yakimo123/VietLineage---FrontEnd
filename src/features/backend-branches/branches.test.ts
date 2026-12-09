import { afterEach, describe, expect, it, vi } from 'vitest';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import {
  applyExpandedBranchSlice,
  collapseBranchSlice,
  createBranchCanvasState,
  projectBranchCanvas,
} from './branch-graph-state';
import {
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
  };

  const slice14: BranchGraphResponse = {
    branchId: 14,
    branchVersion: 3,
    graph: {
      treeId: 7,
      version: 25,
      focusMemberId: 120,
      direction: 'DESCENDANTS',
      depth: 4,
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
  };

  const slice15: BranchGraphResponse = {
    branchId: 15,
    branchVersion: 0,
    graph: {
      treeId: 7,
      version: 25,
      focusMemberId: 130,
      direction: 'DESCENDANTS',
      depth: 4,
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
});

describe('branchesRepository HTTP 201 envelope & query allowlists', () => {
  afterEach(() => {
    endTokenSession();
    vi.restoreAllMocks();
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
  });
});
