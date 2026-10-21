import { describe, expect, it } from 'vitest';
import { defaultTerm, overrideProblem, termGroups } from './kinship-terms';

describe('regional address words', () => {
  it('follows the northern convention', () => {
    expect(defaultTerm('NORTHERN', 'PATERNAL_OLDER_SISTER')).toBe('bác');
    expect(defaultTerm('NORTHERN', 'PATERNAL_YOUNGER_SISTER_SPOUSE')).toBe('chú');
    expect(defaultTerm('NORTHERN', 'MATERNAL_YOUNGER_BROTHER_SPOUSE')).toBe('mợ');
  });
  it('lets central families choose the word for an aunt’s husband', () => {
    expect(defaultTerm('CENTRAL', 'PATERNAL_OLDER_SISTER')).toBe('cô');
    expect(defaultTerm('CENTRAL', 'MATERNAL_OLDER_SISTER_SPOUSE')).toBeNull();
    expect(defaultTerm('SOUTHERN', 'MATERNAL_OLDER_SISTER_SPOUSE')).toBe('dượng');
  });
  it('lists every term once and validates custom words', () => {
    const terms = termGroups.flatMap((group) => group.terms.map((item) => item.term));
    expect(new Set(terms).size).toBe(16);
    expect(overrideProblem('Bác hai')).toBeNull();
    expect(overrideProblem('<b>')).toMatch(/ký tự/);
    expect(overrideProblem('x'.repeat(41))).toMatch(/40/);
  });
});
