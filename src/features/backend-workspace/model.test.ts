import { describe, expect, it } from 'vitest';
import {
  boundsSchema,
  clanSchema,
  describeRelationship,
  edgePath,
  formatGenealogyDate,
  graphBirthLabel,
  graphSchema,
  kinshipSchema,
  layoutBackendGraph,
  memberDetailSchema,
  NODE_HEIGHT,
  NODE_WIDTH,
  pageSchema,
  treeSchema,
} from './model';
import type { BackendEdge, BackendGraph, BackendNode } from './model';

function node(id: number, fullName = `Hồ sơ ${id}`): BackendNode {
  return { id, fullName, gender: 'UNKNOWN', lifeStatus: 'UNKNOWN', archived: false };
}
function edge(
  id: number,
  fromMemberId: number,
  toMemberId: number,
  type: BackendEdge['type'] = 'PARENT_CHILD',
): BackendEdge {
  return { id, version: 0, fromMemberId, toMemberId, type };
}
function graph(nodes: BackendNode[], edges: BackendEdge[] = []): BackendGraph {
  return {
    treeId: 9,
    version: 0,
    direction: 'FAMILY',
    depth: 3,
    nodes,
    edges,
    limitReached: false,
    hasMore: false,
    completeness: 'SCOPE_COMPLETE',
  };
}
describe('backend workspace contracts', () => {
  it('accepts numeric server IDs and unfiltered clan metadata without granting capability', () => {
    const data = clanSchema.parse({ id: 1, name: 'Họ Nguyễn', ownerId: 99, role: 'LEADER' });
    expect(data).toEqual({ id: 1, name: 'Họ Nguyễn' });
    expect('ownerId' in data).toBe(false);
    expect('role' in data).toBe(false);
  });
  it('rejects unsafe IDs rather than rounding a different identity', () => {
    expect(
      clanSchema.safeParse({ id: Number.MAX_SAFE_INTEGER + 1, name: 'Họ Nguyễn' }).success,
    ).toBe(false);
    expect(clanSchema.safeParse({ id: '1', name: 'Họ Nguyễn' }).success).toBe(false);
  });
  it('uses backend pageNumber/content, not a guessed items wrapper', () => {
    expect(
      pageSchema(clanSchema).parse({
        content: [{ id: 1, name: 'Họ Nguyễn' }],
        pageNumber: 0,
        pageSize: 12,
        totalElements: 1,
        totalPages: 1,
        last: true,
      }).content,
    ).toHaveLength(1);
    expect(pageSchema(clanSchema).safeParse({ items: [], page: 0 }).success).toBe(false);
  });
  it('preserves tree version zero and no inferred owner permission', () => {
    expect(treeSchema.parse({ id: 2, clanId: 1, name: 'Gia phả', version: 0 })).toEqual({
      id: 2,
      clanId: 1,
      name: 'Gia phả',
      version: 0,
    });
  });
  it('accepts UNKNOWN gender, UNSPECIFIED parent role and both unions without flattening', () => {
    const data = graphSchema.parse(
      graph(
        [node(1), node(2), node(3), node(4)],
        [
          { ...edge(1, 1, 2, 'SPOUSE'), partnershipState: 'DIVORCED', episode: 'Hôn phối trước' },
          { ...edge(2, 1, 3, 'SPOUSE'), partnershipState: 'ACTIVE' },
          { ...edge(3, 1, 4), role: 'UNSPECIFIED', kind: 'ADOPTIVE' },
        ],
      ),
    );
    expect(data.edges).toHaveLength(3);
    expect(data.edges[0].partnershipState).toBe('DIVORCED');
    expect(data.edges[1].partnershipState).toBe('ACTIVE');
    expect(data.edges[2]).toMatchObject({
      fromMemberId: 1,
      toMemberId: 4,
      kind: 'ADOPTIVE',
      role: 'UNSPECIFIED',
    });
  });
  it('retains hasMore even though depth scope is complete', () => {
    expect(graphSchema.parse({ ...graph([node(1)]), hasMore: true }).hasMore).toBe(true);
  });
  it('rejects missing or duplicated graph endpoints', () => {
    expect(graphSchema.safeParse(graph([node(1)], [edge(1, 1, 2)])).success).toBe(false);
    expect(graphSchema.safeParse(graph([node(1), node(1)])).success).toBe(false);
    expect(
      graphSchema.safeParse(graph([node(1), node(2)], [edge(1, 1, 2), edge(1, 2, 1)])).success,
    ).toBe(false);
  });
  it('does not silently turn unsupported edge enums into parents', () => {
    expect(
      graphSchema.safeParse(
        graph([node(1), node(2)], [{ ...edge(1, 1, 2), type: 'GUESS' } as unknown as BackendEdge]),
      ).success,
    ).toBe(false);
  });
  it('accepts source-calendar bounds without inventing converted dates', () => {
    expect(
      boundsSchema.parse({
        calendar: 'LUNAR',
        precision: 'DAY',
        qualifier: 'EXACT',
        earliest: null,
        latest: null,
      }).earliest,
    ).toBeNull();
  });
  it('accepts native profile data with no birth or death date', () => {
    const detail = memberDetailSchema.parse({
      id: 1,
      version: 0,
      familyTreeId: 9,
      fullName: 'Chưa rõ',
      lifeStatus: 'MISSING',
      visibility: 'RESTRICTED',
      archived: false,
      unknownName: true,
    });
    expect(detail.birthDate).toBeUndefined();
    expect(detail.lifeStatus).toBe('MISSING');
  });
  it('keeps server kinship uncertainty and both directional terms', () => {
    const result = kinshipSchema.parse({
      treeId: 9,
      graphVersion: 2,
      fromMemberId: 1,
      toMemberId: 2,
      mode: 'FAMILY',
      status: 'INDETERMINATE',
      relations: [
        {
          type: 'UNCLE_AUNT',
          fromCallsTo: 'Bác',
          toCallsFrom: 'Cháu',
          commonAncestorIds: [],
          paths: [],
          missingFacts: ['Chưa rõ thứ bậc'],
          explanationsTruncated: true,
        },
      ],
      pathNodes: [node(1), node(2)],
      limitReached: true,
    });
    expect(result.relations[0].toCallsFrom).toBe('Cháu');
    expect(result.relations[0].missingFacts).toHaveLength(1);
    expect(result.limitReached).toBe(true);
  });
});

describe('source dates and relationship labels', () => {
  it('does not replace unknown or year-only birth with January 1', () => {
    expect(formatGenealogyDate(undefined)).toBe('Chưa rõ');
    expect(
      formatGenealogyDate({ calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: 1940 }),
    ).toBe('Năm 1940');
    expect(graphBirthLabel({ ...node(1), birthYear: 1940 })).toContain('chưa rõ độ chính xác');
  });
  it('preserves approximate and lunar precision rather than using legacy dates', () => {
    expect(
      formatGenealogyDate(
        {
          calendar: 'LUNAR',
          precision: 'DAY',
          qualifier: 'APPROXIMATE',
          day: 20,
          month: 4,
          leapMonth: true,
        },
        '1940-01-01',
      ),
    ).toBe('Khoảng 20/4 (tháng nhuận) (âm lịch)');
  });
  it('keeps unspecified raw source instead of claiming Gregorian date', () => {
    expect(
      formatGenealogyDate({
        calendar: 'UNSPECIFIED',
        precision: 'UNKNOWN',
        qualifier: 'UNKNOWN',
        rawText: 'Khoảng đầu thế kỷ trước',
      }),
    ).toBe('Khoảng đầu thế kỷ trước (chưa rõ lịch)');
  });
  it('formats explicit range bounds and legacy exact source', () => {
    expect(
      formatGenealogyDate({
        calendar: 'SOLAR',
        precision: 'UNKNOWN',
        qualifier: 'RANGE',
        rangeStart: '1900-01-01',
        rangeEnd: '1910-12-31',
      }),
    ).toBe('1900-01-01 – 1910-12-31');
    expect(formatGenealogyDate(null, '1980-04-03')).toBe('03/04/1980');
  });
  it('distinguishes exact source from broad graph bounds', () => {
    expect(
      graphBirthLabel({ ...node(1), earliestBirth: '1980-04-03', latestBirth: '1980-04-03' }),
    ).toBe('03/04/1980');
    expect(
      graphBirthLabel({
        ...node(1),
        birthYear: 1940,
        earliestBirth: '1940-01-01',
        latestBirth: '1940-12-31',
      }),
    ).toBe('1940-01-01 – 1940-12-31');
  });
  it('does not infer biological parentage or active marriage', () => {
    expect(describeRelationship(edge(1, 1, 2))).toBe('Cha/mẹ → con');
    expect(
      describeRelationship({ ...edge(2, 1, 2, 'SPOUSE'), partnershipState: 'WIDOWED' }),
    ).toContain('Góa');
    expect(describeRelationship({ ...edge(3, 1, 2), kind: 'LEGAL', role: 'MOTHER' })).toBe(
      'Cha/mẹ → con · Mẹ · Pháp lý',
    );
  });
});

describe('native graph drawing', () => {
  it('groups historical partners without losing the exact child-parent endpoints', () => {
    const data = graph(
      [node(1), node(2), node(3), node(4)],
      [edge(1, 1, 2, 'SPOUSE'), edge(2, 1, 3, 'SPOUSE'), edge(3, 1, 4), edge(4, 2, 4)],
    );
    const layout = layoutBackendGraph(data);
    const positions = new Map(layout.nodes.map((item) => [item.node.id, item]));
    expect(positions.get(1)!.y).toBe(positions.get(2)!.y);
    expect(positions.get(2)!.y).toBe(positions.get(3)!.y);
    expect(positions.get(4)!.y).toBeGreaterThan(positions.get(1)!.y + NODE_HEIGHT);
    const path = edgePath(data.edges[2], positions.get(1)!, positions.get(4)!, 0);
    expect(path).toContain(
      `M ${positions.get(1)!.x + NODE_WIDTH / 2} ${positions.get(1)!.y + NODE_HEIGHT}`,
    );
    expect(path).toMatch(/ V [\d.]+ H [\d.]+ V [\d.]+$/);
  });
  it('never lets peer cards overlap and stays within scrollable canvas', () => {
    const layout = layoutBackendGraph(
      graph(Array.from({ length: 100 }, (_, index) => node(index + 1))),
    );
    const ordered = [...layout.nodes].sort((a, b) => a.x - b.x);
    for (let i = 1; i < ordered.length; i++)
      expect(ordered[i].x).toBeGreaterThan(ordered[i - 1].x + NODE_WIDTH);
    expect(ordered.at(-1)!.x + NODE_WIDTH).toBeLessThan(layout.width);
    expect(layout.nodes.every((item) => Number.isFinite(item.x) && Number.isFinite(item.y))).toBe(
      true,
    );
  });
  it('handles a complex condensed cycle without infinite traversal or a false generation claim', () => {
    const layout = layoutBackendGraph(
      graph([node(1), node(2), node(3)], [edge(1, 1, 2), edge(2, 2, 3), edge(3, 3, 1)]),
    );
    expect(layout.nodes).toHaveLength(3);
    expect(layout.unsettled).toBe(true);
  });
  it('does not promote guardianship or sibling assertions to parent generations', () => {
    const layout = layoutBackendGraph(graph([node(1), node(2)], [edge(1, 1, 2, 'GUARDIAN')]));
    expect(layout.nodes[0].y).toBe(layout.nodes[1].y);
  });
  it('routes cross-layer guardianship through side gutters, never a false parent port', () => {
    const data = graph([node(1), node(2), node(3)], [edge(1, 1, 2), edge(2, 2, 3, 'GUARDIAN')]);
    const layout = layoutBackendGraph(data);
    const from = layout.nodes.find((item) => item.node.id === 2)!;
    const to = layout.nodes.find((item) => item.node.id === 3)!;
    expect(edgePath(data.edges[1], from, to, 0)).toContain(
      `M ${from.x + NODE_WIDTH} ${from.y + NODE_HEIGHT / 2} H `,
    );
  });
});
