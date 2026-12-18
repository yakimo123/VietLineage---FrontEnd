import { describe, expect, it } from 'vitest';
import { defaultTerm, overrideProblem, termGroups } from './kinship-terms';
import { kinshipGroups } from './kinship-catalog';

describe('regional address words', () => {
  it('covers 65 unique editable roles with regional defaults and child fallback', () => {
    const terms = kinshipGroups.flatMap((group) => [...group.terms]);
    expect(terms).toHaveLength(65);
    expect(new Set(terms.map((term) => term.term)).size).toBe(65);
    for (const vocabulary of ['NORTHERN', 'CENTRAL', 'SOUTHERN'] as const)
      for (const item of terms) expect(defaultTerm(vocabulary, item.term)).not.toBeUndefined();
    expect(defaultTerm('SOUTHERN', 'GREAT_GRANDFATHER')).toBe('ông cố');
    expect(defaultTerm('NORTHERN', 'HUSBAND_FATHER')).toBe('bố chồng');
    expect(defaultTerm('SOUTHERN', 'WIFE_MOTHER')).toBe('má vợ');
    expect(defaultTerm('NORTHERN', 'NIECE_NEPHEW', 'CON')).toBe('con');
    expect(defaultTerm('NORTHERN', 'SON', 'CHAU', { CHILD: 'con yêu' })).toBe('con yêu');
  });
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
  it('shows the sibling-in-law words the lookup shows', () => {
    expect(defaultTerm('NORTHERN', 'OLDER_BROTHER_WIFE')).toBe('chị dâu');
    expect(defaultTerm('SOUTHERN', 'YOUNGER_SISTER_HUSBAND')).toBe('em rể');
    expect(defaultTerm('CENTRAL', 'HUSBAND_YOUNGER_SISTER')).toBe('em chồng');
    expect(defaultTerm('NORTHERN', 'WIFE_OLDER_SISTER')).toBe('chị vợ');
  });
  it('lists every term once and validates custom words', () => {
    const terms = termGroups.flatMap((group) => group.terms.map((item) => item.term));
    expect(new Set(terms).size).toBe(16);
    expect(overrideProblem('Bác hai')).toBeNull();
    expect(overrideProblem('<b>')).toMatch(/ký tự/);
    expect(overrideProblem('x'.repeat(41))).toMatch(/40/);
  });
});
