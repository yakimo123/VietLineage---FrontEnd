import { describe, expect, it } from 'vitest';
import { membersFixture } from '@/features/members/data';
import type { Member } from '@/features/members/types';
import { findRelationship } from './relationship';

describe('findRelationship', () => {
  it('uses the recorded parent, child, and spouse links in both directions', () => {
    expect(findRelationship(membersFixture, 'an', 'hung')?.label).toBe('Cha');
    expect(findRelationship(membersFixture, 'hung', 'an')?.label).toBe('Con trai');
    expect(findRelationship(membersFixture, 'minh', 'lan')?.steps).toHaveLength(1);
    expect(findRelationship(membersFixture, 'lan', 'minh')?.label).toBe('Chồng');
  });

  it('describes grandparents, siblings, aunts and uncles, and cousins through real paths', () => {
    expect(findRelationship(membersFixture, 'an', 'minh')?.label).toBe('Ông nội');
    expect(findRelationship(membersFixture, 'minh', 'an')?.label).toBe('Cháu nội');
    expect(findRelationship(membersFixture, 'lan', 'nam')?.label).toBe('Cháu ngoại');
    expect(findRelationship(membersFixture, 'an', 'linh')?.label).toBe('Em gái');
    expect(findRelationship(membersFixture, 'linh', 'an')?.label).toBe('Anh trai');
    expect(findRelationship(membersFixture, 'an', 'ha')?.label).toBe('Anh/chị/em của cha');
    const cousin = findRelationship(membersFixture, 'an', 'nam');
    expect(cousin?.label).toBe('Anh/chị/em họ');
    expect(cousin?.people.map((person) => person.id)).toEqual(['an', 'hung', 'minh', 'ha', 'nam']);
  });

  it('does not invent a blood relation when the shortest path includes marriage', () => {
    const relation = findRelationship(membersFixture, 'an', 'duc');
    expect(relation?.label).toBe('Liên hệ qua hôn nhân');
    expect(relation?.steps.at(-1)?.kind).toBe('spouse');
  });

  it('handles one-sided spouse data, missing references, and disconnected records', () => {
    const first: Member = {
      ...membersFixture[0],
      id: 'first',
      fatherId: 'missing',
      motherId: undefined,
      spouseId: 'second',
    };
    const second: Member = { ...membersFixture[1], id: 'second', spouseId: undefined };
    const outsider: Member = {
      ...membersFixture[2],
      id: 'outsider',
      fatherId: undefined,
      motherId: undefined,
      spouseId: undefined,
    };
    expect(findRelationship([first, second, outsider], 'second', 'first')?.label).toBe('Chồng');
    expect(findRelationship([first, second, outsider], 'first', 'outsider')).toBeNull();
    expect(findRelationship([first, second, outsider], 'first', 'missing')).toBeNull();
  });

  it('handles a self lookup and cycles without revisiting members', () => {
    const first: Member = {
      ...membersFixture[0],
      id: 'first',
      fatherId: 'second',
      spouseId: undefined,
    };
    const second: Member = {
      ...membersFixture[1],
      id: 'second',
      fatherId: 'first',
      spouseId: undefined,
    };
    expect(findRelationship([first, second], 'first', 'first')).toMatchObject({
      label: 'Cùng một người',
      steps: [],
    });
    expect(findRelationship([first, second], 'first', 'second')?.steps).toHaveLength(1);
  });
});
