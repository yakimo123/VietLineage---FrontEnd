import { describe, expect, it } from 'vitest';
import type { Member } from '@/features/members/types';
import { membersFixture } from '@/features/members/data';
import { buildTreeGeometry, type TreeCardBox } from './tree-geometry';

const person = (id: string, extra: Partial<Member> = {}): Member => ({
  ...membersFixture[0],
  id,
  fullName: id,
  fatherId: undefined,
  motherId: undefined,
  spouseId: undefined,
  ...extra,
});
const box = (left: number, top: number, height = 94): TreeCardBox => ({
  left,
  top,
  width: 204,
  height,
});
const parents = [
  person('father', { spouseId: 'mother' }),
  person('mother', { spouseId: 'father' }),
];
const cards = new Map([
  ['father', box(100, 0)],
  ['mother', box(336, 0)],
  ['child', box(0, 174)],
  ['partner', box(236, 174)],
  ['sibling', box(500, 174)],
]);

describe('measured family-tree connectors', () => {
  it('joins a biological child card, not that child’s spouse/household midpoint', () => {
    const records = [
      ...parents,
      person('child', { fatherId: 'father', motherId: 'mother', spouseId: 'partner' }),
      person('partner', { spouseId: 'child' }),
    ];
    const geometry = buildTreeGeometry(records, cards, [
      ['father', 'mother'],
      ['child', 'partner'],
    ]);
    expect(geometry.lineages[0].children).toEqual([{ memberId: 'child', path: 'M 102 134 V 174' }]);
    expect(geometry.lineages[0].trunk).toBe('M 320 47 V 134 M 102 134 H 320');
    expect(geometry.marriages).toHaveLength(2);
  });
  it('connects the recorded parent alone when the displayed spouse is not a recorded parent', () => {
    const geometry = buildTreeGeometry(
      [...parents, person('child', { fatherId: 'father' })],
      cards,
      [['father', 'mother']],
    );
    expect(geometry.lineages[0].parentIds).toEqual(['father']);
    expect(geometry.lineages[0].trunk).toBe('M 202 94 V 134 M 102 134 H 202');
  });
  it('creates one sibling bus and precise individual drops for unequal subtrees', () => {
    const geometry = buildTreeGeometry(
      [
        ...parents,
        person('child', { fatherId: 'father', motherId: 'mother' }),
        person('sibling', { fatherId: 'father', motherId: 'mother' }),
      ],
      cards,
      [['father', 'mother']],
    );
    expect(geometry.lineages).toHaveLength(1);
    expect(geometry.lineages[0].trunk).toBe('M 320 47 V 134 M 102 134 H 602');
    expect(geometry.lineages[0].children).toEqual([
      { memberId: 'child', path: 'M 102 134 V 174' },
      { memberId: 'sibling', path: 'M 602 134 V 174' },
    ]);
  });
  it('uses the actual tallest parent bottom and child top instead of hardcoded card heights', () => {
    const tall = new Map(cards);
    tall.set('father', box(100, 0, 150));
    tall.set('mother', box(336, 28, 94));
    tall.set('child', box(0, 230));
    const geometry = buildTreeGeometry(
      [...parents, person('child', { fatherId: 'father', motherId: 'mother' })],
      tall,
      [['father', 'mother']],
    );
    expect(geometry.marriages[0].midpoint.y).toBe(75);
    expect(geometry.lineages[0].children[0].path).toBe('M 102 190 V 230');
    expect(geometry.lineages[0].trunk).toContain('V 190');
  });
  it('does not infer descendants or generation from a marriage or stored Đời', () => {
    const geometry = buildTreeGeometry([...parents, person('child', { generation: 20 })], cards, [
      ['father', 'mother'],
    ]);
    expect(geometry.lineages).toEqual([]);
    expect(geometry.marriages).toHaveLength(1);
  });
  it('does not lose the known parent when the other recorded parent is not in this tree', () => {
    const geometry = buildTreeGeometry(
      [...parents, person('child', { fatherId: 'father', motherId: 'outside' })],
      cards,
      [['father', 'mother']],
    );
    expect(geometry.lineages[0].parentIds).toEqual(['father']);
    expect(geometry.unplacedRelationships).toBe(0);
  });
  it('counts nonhierarchical/cyclic links instead of drawing through a card', () => {
    const geometry = buildTreeGeometry(
      [person('father', { fatherId: 'child' }), person('child', { fatherId: 'father' })],
      cards,
      [],
    );
    expect(geometry.unplacedRelationships).toBe(1);
    expect(geometry.lineages).toHaveLength(1);
    expect(geometry.lineages[0].children[0].memberId).toBe('child');
  });
  it('keeps differently recorded parent groups distinct and does not invent a marriage', () => {
    const geometry = buildTreeGeometry(
      [
        ...parents,
        person('child', { fatherId: 'father' }),
        person('sibling', { motherId: 'mother' }),
      ],
      cards,
      [],
    );
    expect(geometry.lineages.map((lineage) => lineage.parentIds)).toEqual([['father'], ['mother']]);
    expect(geometry.marriages).toEqual([]);
  });
});
