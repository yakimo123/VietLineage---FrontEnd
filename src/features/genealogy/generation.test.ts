import { describe, expect, it } from 'vitest';
import { membersFixture } from '@/features/members/data';
import type { Member } from '@/features/members/types';
import { descendantLevels, formatRelativeGeneration, traceLineage } from './generation';

describe('relative generations and selected blood-line side', () => {
  it('keeps maternal and paternal anchors explicit rather than switching silently', () => {
    expect(
      traceLineage(membersFixture, 'an', 'paternal').people.map((person) => person.id),
    ).toEqual(['minh', 'hung', 'an']);
    expect(
      traceLineage(membersFixture, 'an', 'maternal').people.map((person) => person.id),
    ).toEqual(['mai', 'an']);
    expect(
      traceLineage(membersFixture, 'nam', 'paternal').people.map((person) => person.id),
    ).toEqual(['duc', 'nam']);
    expect(
      traceLineage(membersFixture, 'nam', 'maternal').people.map((person) => person.id),
    ).toEqual(['minh', 'ha', 'nam']);
  });
  it('groups descendants through either recorded parent but does not count spouses as blood relatives', () => {
    const levels = descendantLevels(membersFixture, 'minh');
    expect(levels.get('an')).toBe(2);
    expect(levels.get('linh')).toBe(2);
    expect(levels.get('nam')).toBe(2);
    expect(levels.has('lan')).toBe(false);
    expect(levels.has('duc')).toBe(false);
    expect(formatRelativeGeneration(descendantLevels(membersFixture, 'mai').get('an'))).toBe(
      'Thế hệ +1',
    );
    expect(membersFixture.find((person) => person.id === 'an')?.generation).toBe(3);
  });
  it('does not invent maternal ancestors from a spouse link', () => {
    expect(
      traceLineage(membersFixture, 'mai', 'maternal').people.map((person) => person.id),
    ).toEqual(['mai']);
    expect(descendantLevels(membersFixture, 'unknown').size).toBe(0);
    expect(formatRelativeGeneration(undefined)).toBe('Chưa xác định');
  });
  it('stops cycles and withholds ambiguous relative levels', () => {
    const a: Member = { ...membersFixture[0], id: 'a', fatherId: 'b', spouseId: undefined };
    const b: Member = { ...membersFixture[1], id: 'b', fatherId: 'a', spouseId: undefined };
    const c: Member = {
      ...membersFixture[2],
      id: 'c',
      fatherId: 'b',
      motherId: 'a',
      spouseId: undefined,
    };
    expect(traceLineage([a, b, c], 'a', 'paternal').cyclic).toBe(true);
    expect(descendantLevels([a, b, c], 'a').size).toBe(0);
  });
});
