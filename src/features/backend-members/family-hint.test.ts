import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import { familyHint } from './family-hint';

type Graph = Pick<BackendGraph, 'nodes' | 'edges'>;
const person = (id: number, fullName: string, gender: BackendNode['gender']): BackendNode => ({
  id,
  fullName,
  gender,
  lifeStatus: 'ALIVE',
  archived: false,
});
const partnership = (
  id: number,
  partnerId: number,
  partnershipState: BackendEdge['partnershipState'],
  type: 'SPOUSE' | 'PARTNER' = 'SPOUSE',
): BackendEdge => ({
  id,
  version: 0,
  fromMemberId: 1,
  toMemberId: partnerId,
  type,
  partnershipState,
});
const graphWith = (...edges: BackendEdge[]): Graph => ({
  nodes: [
    person(1, 'Trần Thị Ngọc', 'FEMALE'),
    person(2, 'Nguyễn Văn Khải', 'MALE'),
    person(3, 'Lê Đình Hòa', 'MALE'),
    person(4, 'Nguyễn Thị Mai', 'FEMALE'),
  ],
  edges,
});

describe('recorded family hints', () => {
  it('preserves the existing short label for an explicitly active marriage', () => {
    expect(familyHint(graphWith(partnership(1, 2, 'ACTIVE')), 1)).toBe('Vợ ông Nguyễn Văn Khải');
    expect(familyHint(graphWith(partnership(1, 2, 'ACTIVE')), 2)).toBe('Chồng bà Trần Thị Ngọc');
  });

  it.each([
    ['DIVORCED', 'Đã ly hôn'],
    ['SEPARATED', 'Đã ly thân'],
    ['ANNULLED', 'Hủy hôn'],
    ['ENDED', 'Đã kết thúc'],
    ['WIDOWED', 'Góa'],
    ['UNKNOWN', 'Chưa rõ trạng thái'],
  ] as const)('qualifies a %s partnership from the recorded edge', (state, label) => {
    expect(familyHint(graphWith(partnership(1, 2, state)), 1)).toBe(
      `Vợ ông Nguyễn Văn Khải · ${label}`,
    );
  });

  it.each([null, undefined])('does not assume an absent state is active (%s)', (state) => {
    expect(familyHint(graphWith(partnership(1, 2, state)), 1)).toBe(
      'Vợ ông Nguyễn Văn Khải · Chưa rõ trạng thái',
    );
  });

  it('prefers an explicit current marriage over older ended or unknown marriages', () => {
    const graph = graphWith(
      partnership(1, 2, 'DIVORCED'),
      partnership(2, 4, 'UNKNOWN'),
      partnership(3, 3, 'ACTIVE'),
    );
    expect(familyHint(graph, 1)).toBe('Vợ ông Lê Đình Hòa');
    expect(graph.edges.map((edge) => edge.partnershipState)).toEqual([
      'DIVORCED',
      'UNKNOWN',
      'ACTIVE',
    ]);
  });

  it('does not treat separation as the same as an ended marriage', () => {
    expect(
      familyHint(graphWith(partnership(1, 2, 'DIVORCED'), partnership(2, 3, 'SEPARATED')), 1),
    ).toBe('Vợ ông Lê Đình Hòa · Đã ly thân');
  });

  it('does not infer widowhood from life dates or replace the recorded state', () => {
    const graph = graphWith(partnership(1, 2, 'ACTIVE'));
    graph.nodes[1] = {
      ...graph.nodes[1]!,
      lifeStatus: 'DECEASED',
      earliestDeath: '2020-01-01',
      latestDeath: '2020-12-31',
    };
    expect(familyHint(graph, 1)).toBe('Vợ ông Nguyễn Văn Khải');
  });

  it('retains a partner relation without inventing a marriage', () => {
    expect(familyHint(graphWith(partnership(1, 2, 'SEPARATED', 'PARTNER')), 1)).toBe(
      'Bạn đời ông Nguyễn Văn Khải · Đã ly thân',
    );
  });

  it.each([
    ['BIOLOGICAL', 'Con ông Lê Đình Hòa'],
    ['ADOPTIVE', 'Con nuôi của ông Lê Đình Hòa'],
    ['LEGAL', 'Con theo pháp lý của ông Lê Đình Hòa'],
  ] as const)('qualifies %s parentage without changing the recorded links', (kind, expected) => {
    const graph = graphWith(partnership(1, 2, 'ACTIVE'), {
      id: 2,
      version: 0,
      fromMemberId: 3,
      toMemberId: 1,
      type: 'PARENT_CHILD',
      role: 'FATHER',
      kind,
    });
    expect(familyHint(graph, 1)).toBe(expected);
    expect(graph.edges[1]!.kind).toBe(kind);
  });

  it('keeps founder and missing-relation hints unchanged', () => {
    expect(familyHint(graphWith(), 1, 1)).toBe('Đời đầu tiên trong cây');
    expect(familyHint(graphWith(), 1)).toBeNull();
  });
});
