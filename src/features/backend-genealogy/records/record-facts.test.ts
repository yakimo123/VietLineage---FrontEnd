import { describe, expect, it } from 'vitest';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import { childrenOf, describeBounds, parentsOf, timelineOf, unionsOf } from './record-facts';

const node = (id: number, fullName: string, gender: 'MALE' | 'FEMALE', birthYear?: number) =>
  ({
    id,
    fullName,
    gender,
    lifeStatus: 'ALIVE',
    birthYear: birthYear ?? null,
    archived: false,
  }) as BackendNode;
let next = 1;
const edge = (fromMemberId: number, toMemberId: number, type: string, extra = {}) =>
  ({ id: next++, version: 0, fromMemberId, toMemberId, type, ...extra }) as BackendEdge;

// Hòa (1) married Mai (2) then Thu (3); Minh (4) is Hòa+Mai's son, Ngọc (5) is Hòa+Thu's daughter.
const graph = {
  nodes: [
    node(1, 'Lê Đình Hòa', 'MALE', 1945),
    node(2, 'Nguyễn Thị Mai', 'FEMALE', 1948),
    node(3, 'Võ Thị Thu', 'FEMALE', 1958),
    node(4, 'Lê Đình Minh', 'MALE', 1972),
    node(5, 'Lê Thị Ngọc', 'FEMALE', 1986),
  ],
  edges: [
    edge(1, 3, 'SPOUSE', {
      partnershipState: 'ACTIVE',
      validFrom: {
        calendar: 'SOLAR',
        precision: 'YEAR',
        qualifier: 'EXACT',
        earliest: '1984-01-01',
        latest: '1984-12-31',
      },
    }),
    edge(1, 2, 'SPOUSE', {
      partnershipState: 'WIDOWED',
      validFrom: {
        calendar: 'SOLAR',
        precision: 'MONTH',
        qualifier: 'EXACT',
        earliest: '1968-03-01',
        latest: '1968-03-31',
      },
      validUntil: {
        calendar: 'SOLAR',
        precision: 'YEAR',
        qualifier: 'APPROXIMATE',
        earliest: '1980-01-01',
        latest: '1980-12-31',
      },
    }),
    edge(1, 4, 'PARENT_CHILD', { role: 'FATHER', kind: 'BIOLOGICAL' }),
    edge(2, 4, 'PARENT_CHILD', { role: 'MOTHER', kind: 'BIOLOGICAL' }),
    edge(1, 5, 'PARENT_CHILD', { role: 'FATHER', kind: 'BIOLOGICAL' }),
    edge(3, 5, 'PARENT_CHILD', { role: 'MOTHER', kind: 'ADOPTIVE' }),
  ],
};

describe('extended family records', () => {
  it('keeps every marriage as its own record, oldest first, with its own children', () => {
    const unions = unionsOf(graph, 1);
    expect(unions.map((union) => union.partnerId)).toEqual([2, 3]);
    expect(unions[0]!.children).toEqual([4]);
    expect(unions[1]!.children).toEqual([5]);
  });

  it('reads father and mother from each child link, including adoption', () => {
    expect(parentsOf(graph, 5).map((parent) => `${parent.word}:${parent.kind}`)).toEqual([
      'Cha:',
      'Mẹ:nuôi',
    ]);
    expect(childrenOf(graph, 3)).toEqual([{ childId: 5, father: 1, mother: 3, note: 'con nuôi' }]);
  });

  it('describes dates at the precision recorded', () => {
    expect(describeBounds(graph.edges[1]!.validFrom)).toBe('Tháng 03/1968');
    expect(describeBounds(graph.edges[1]!.validUntil)).toBe('Khoảng năm 1980');
    expect(describeBounds(null)).toBe('');
  });

  it('orders a life story and keeps unknown moments last', () => {
    const story = timelineOf(graph.nodes[0]!, { lifeStatus: 'DECEASED' }, graph);
    expect(story.map((entry) => entry.title)).toEqual([
      'Chào đời',
      'Kết hôn với Nguyễn Thị Mai',
      'Con trai Lê Đình Minh chào đời',
      'Nguyễn Thị Mai qua đời',
      'Kết hôn với Võ Thị Thu',
      'Con gái Lê Thị Ngọc chào đời',
      'Qua đời',
    ]);
    expect(story[0]!.note).toBe('Chỉ biết năm');
    expect(story.at(-1)!.when).toBe('Chưa rõ');
  });
});
