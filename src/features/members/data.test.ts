import { describe, expect, it } from 'vitest';
import { formatLifeYears, matchesMemberSearch, membersFixture } from './data';

describe('member identity display and lookup', () => {
  const an = membersFixture.find((member) => member.id === 'an')!;
  it('searches the full ID actually printed in member tables', () => {
    expect(matchesMemberSearch(an, 'VL-AN')).toBe(true);
    expect(matchesMemberSearch(an, 'nguyen dinh an')).toBe(true);
    expect(matchesMemberSearch(an, 'Da Nang')).toBe(true);
    expect(matchesMemberSearch(an, 'VL-MINH')).toBe(false);
  });
  it('distinguishes living years from a completed lifespan', () => {
    expect(formatLifeYears(an)).toBe('1992 – nay');
    expect(formatLifeYears(membersFixture[0])).toBe('1937 – 2021');
  });
});
