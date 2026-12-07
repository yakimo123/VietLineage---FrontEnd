/**
 * Preview of the default address words the server uses for parents' siblings and their spouses
 * (mirrors KinshipVocabularyTerms on the server; the server stays the source of truth when it
 * names a relationship). `null` means the family must choose its own word.
 */
export type Vocabulary = 'NORTHERN' | 'CENTRAL' | 'SOUTHERN';
import { kinshipGroups, type KinshipTerm } from './kinship-catalog';
export type { KinshipTerm } from './kinship-catalog';

export const termGroups: {
  side: 'Bên nội' | 'Bên ngoại';
  terms: { term: KinshipTerm; who: string }[];
}[] = [
  {
    side: 'Bên nội',
    terms: [
      { term: 'PATERNAL_OLDER_BROTHER', who: 'Anh trai của cha' },
      { term: 'PATERNAL_OLDER_BROTHER_SPOUSE', who: 'Vợ anh trai của cha' },
      { term: 'PATERNAL_YOUNGER_BROTHER', who: 'Em trai của cha' },
      { term: 'PATERNAL_YOUNGER_BROTHER_SPOUSE', who: 'Vợ em trai của cha' },
      { term: 'PATERNAL_OLDER_SISTER', who: 'Chị gái của cha' },
      { term: 'PATERNAL_OLDER_SISTER_SPOUSE', who: 'Chồng chị gái của cha' },
      { term: 'PATERNAL_YOUNGER_SISTER', who: 'Em gái của cha' },
      { term: 'PATERNAL_YOUNGER_SISTER_SPOUSE', who: 'Chồng em gái của cha' },
    ],
  },
  {
    side: 'Bên ngoại',
    terms: [
      { term: 'MATERNAL_OLDER_BROTHER', who: 'Anh trai của mẹ' },
      { term: 'MATERNAL_OLDER_BROTHER_SPOUSE', who: 'Vợ anh trai của mẹ' },
      { term: 'MATERNAL_YOUNGER_BROTHER', who: 'Em trai của mẹ' },
      { term: 'MATERNAL_YOUNGER_BROTHER_SPOUSE', who: 'Vợ em trai của mẹ' },
      { term: 'MATERNAL_OLDER_SISTER', who: 'Chị gái của mẹ' },
      { term: 'MATERNAL_OLDER_SISTER_SPOUSE', who: 'Chồng chị gái của mẹ' },
      { term: 'MATERNAL_YOUNGER_SISTER', who: 'Em gái của mẹ' },
      { term: 'MATERNAL_YOUNGER_SISTER_SPOUSE', who: 'Chồng em gái của mẹ' },
    ],
  },
];

export function defaultTerm(
  vocabulary: Vocabulary,
  term: KinshipTerm,
  junior = 'CHAU',
  overrides: Record<string, string> = {},
): string | null {
  const item = kinshipGroups
    .flatMap((group) => [...group.terms])
    .find((item) => item.term === term);
  if (item?.fallback != null) {
    if (term === 'NIECE_NEPHEW') return junior === 'CON' ? 'con' : 'cháu';
    if (term === 'SON' || term === 'DAUGHTER') return overrides.CHILD?.trim() || 'con';
    if (term === 'HUSBAND_FATHER' || term === 'WIFE_FATHER')
      return `${vocabulary === 'NORTHERN' ? 'bố' : 'ba'} ${term === 'HUSBAND_FATHER' ? 'chồng' : 'vợ'}`;
    if (term === 'HUSBAND_MOTHER' || term === 'WIFE_MOTHER')
      return `${vocabulary === 'SOUTHERN' ? 'má' : 'mẹ'} ${term === 'HUSBAND_MOTHER' ? 'chồng' : 'vợ'}`;
    if (vocabulary === 'SOUTHERN') {
      const southern: Partial<Record<KinshipTerm, string>> = {
        GREAT_GRANDFATHER: 'ông cố',
        GREAT_GRANDMOTHER: 'bà cố',
        GREAT_GREAT_GRANDFATHER: 'ông sơ',
        GREAT_GREAT_GRANDMOTHER: 'bà sơ',
      };
      return southern[term] ?? item.fallback;
    }
    return item.fallback;
  }
  if (vocabulary === 'NORTHERN') {
    switch (term) {
      case 'PATERNAL_OLDER_BROTHER':
      case 'PATERNAL_OLDER_SISTER':
      case 'MATERNAL_OLDER_BROTHER':
      case 'MATERNAL_OLDER_SISTER':
      case 'PATERNAL_OLDER_BROTHER_SPOUSE':
      case 'PATERNAL_OLDER_SISTER_SPOUSE':
      case 'MATERNAL_OLDER_BROTHER_SPOUSE':
      case 'MATERNAL_OLDER_SISTER_SPOUSE':
        return 'bác';
      case 'PATERNAL_YOUNGER_BROTHER':
      case 'PATERNAL_YOUNGER_SISTER_SPOUSE':
      case 'MATERNAL_YOUNGER_SISTER_SPOUSE':
        return 'chú';
      case 'PATERNAL_YOUNGER_SISTER':
        return 'cô';
      case 'MATERNAL_YOUNGER_BROTHER':
        return 'cậu';
      case 'MATERNAL_YOUNGER_SISTER':
        return 'dì';
      case 'PATERNAL_YOUNGER_BROTHER_SPOUSE':
        return 'thím';
      case 'MATERNAL_YOUNGER_BROTHER_SPOUSE':
        return 'mợ';
    }
  }
  switch (term) {
    case 'PATERNAL_OLDER_BROTHER':
    case 'PATERNAL_OLDER_BROTHER_SPOUSE':
      return 'bác';
    case 'PATERNAL_YOUNGER_BROTHER':
      return 'chú';
    case 'PATERNAL_OLDER_SISTER':
    case 'PATERNAL_YOUNGER_SISTER':
      return 'cô';
    case 'MATERNAL_OLDER_BROTHER':
    case 'MATERNAL_YOUNGER_BROTHER':
      return 'cậu';
    case 'MATERNAL_OLDER_SISTER':
    case 'MATERNAL_YOUNGER_SISTER':
      return 'dì';
    case 'PATERNAL_YOUNGER_BROTHER_SPOUSE':
      return 'thím';
    case 'MATERNAL_OLDER_BROTHER_SPOUSE':
    case 'MATERNAL_YOUNGER_BROTHER_SPOUSE':
      return 'mợ';
    // Huế and Quảng Nam differ here, so a central family chooses its own word.
    default:
      return vocabulary === 'SOUTHERN' ? 'dượng' : null;
  }
}

/** A custom word the server accepts: 1–40 characters, no control characters or angle brackets. */
export function overrideProblem(value: string) {
  const text = value.trim();
  if (!text) return null;
  if (text.length > 40) return 'Tối đa 40 ký tự.';
  if (/[<>\p{Cc}]/u.test(text)) return 'Không dùng ký tự < > hoặc ký tự điều khiển.';
  return null;
}
