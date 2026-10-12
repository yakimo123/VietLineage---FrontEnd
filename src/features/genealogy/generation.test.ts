import { describe, expect, it } from 'vitest';
import { membersFixture } from '@/features/members/data';
import type { Member } from '@/features/members/types';
import {
  descendantLevels,
  filterGenerationMembers,
  formatRelativeGeneration,
  traceDescendantPath,
  traceLineage,
} from './generation';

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

describe('generation lookup filters', () => {
  const filters = { query: '', ordinal: '', relativeLevel: '', anchorId: 'minh' };

  it('matches names without accents and the displayed member code, not unrelated hometown text', () => {
    expect(
      filterGenerationMembers(membersFixture, { ...filters, query: 'NGUYEN DINH AN' }).map(
        (person) => person.id,
      ),
    ).toEqual(['an']);
    expect(
      filterGenerationMembers(membersFixture, { ...filters, query: 'vl-NAM' }).map(
        (person) => person.id,
      ),
    ).toEqual(['nam']);
    expect(filterGenerationMembers(membersFixture, { ...filters, query: 'Đà Nẵng' })).toEqual([]);
  });

  it('filters stored Đời independently of relative levels and does not count a spouse', () => {
    const nonMatchingOrdinal = membersFixture.map((person) =>
      person.id === 'an' ? { ...person, generation: 8 } : person,
    );
    expect(
      filterGenerationMembers(nonMatchingOrdinal, {
        ...filters,
        ordinal: '8',
        relativeLevel: '2',
      }).map((person) => person.id),
    ).toEqual(['an']);
    expect(
      filterGenerationMembers(membersFixture, { ...filters, relativeLevel: '0' }).map(
        (person) => person.id,
      ),
    ).toEqual(['minh']);
    expect(
      filterGenerationMembers(membersFixture, { ...filters, ordinal: '1', relativeLevel: '0' }).map(
        (person) => person.id,
      ),
    ).toEqual(['minh']);
  });

  it('uses the chosen anchor through mother or father and withholds unrecorded relationships', () => {
    expect(
      filterGenerationMembers(membersFixture, { ...filters, relativeLevel: '2' }).map(
        (person) => person.id,
      ),
    ).toEqual(['an', 'linh', 'nam']);
    expect(
      filterGenerationMembers(membersFixture, {
        ...filters,
        anchorId: 'duc',
        relativeLevel: '1',
      }).map((person) => person.id),
    ).toEqual(['nam']);
    expect(
      filterGenerationMembers(membersFixture, {
        ...filters,
        anchorId: 'unknown',
        relativeLevel: '1',
      }),
    ).toEqual([]);
    expect(traceDescendantPath(membersFixture, 'minh', 'nam').map((person) => person.id)).toEqual([
      'minh',
      'ha',
      'nam',
    ]);
    expect(traceDescendantPath(membersFixture, 'minh', 'duc')).toEqual([]);
  });

  it('does not create a path for ambiguous or cyclic levels', () => {
    const cyclic = membersFixture.map((person) =>
      person.id === 'minh' ? { ...person, fatherId: 'an' } : person,
    );
    expect(traceDescendantPath(cyclic, 'minh', 'an')).toEqual([]);
    expect(filterGenerationMembers(cyclic, { ...filters, relativeLevel: '2' })).toEqual([]);
  });
});
