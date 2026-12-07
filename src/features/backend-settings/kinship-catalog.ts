export const kinshipGroups = [
  {
    id: 'parents',
    title: 'Cha mẹ & ông bà',
    terms: [
      {
        term: 'FATHER',
        who: 'Cha',
        fallback: 'cha',
      },
      {
        term: 'MOTHER',
        who: 'Mẹ',
        fallback: 'mẹ',
      },
      {
        term: 'PATERNAL_GRANDFATHER',
        who: 'Ông nội',
        fallback: 'ông nội',
      },
      {
        term: 'PATERNAL_GRANDMOTHER',
        who: 'Bà nội',
        fallback: 'bà nội',
      },
      {
        term: 'MATERNAL_GRANDFATHER',
        who: 'Ông ngoại',
        fallback: 'ông ngoại',
      },
      {
        term: 'MATERNAL_GRANDMOTHER',
        who: 'Bà ngoại',
        fallback: 'bà ngoại',
      },
      {
        term: 'GREAT_GRANDFATHER',
        who: 'Cụ ông (kèm nhánh nội/ngoại)',
        fallback: 'cụ ông',
      },
      {
        term: 'GREAT_GRANDMOTHER',
        who: 'Cụ bà (kèm nhánh nội/ngoại)',
        fallback: 'cụ bà',
      },
      {
        term: 'GREAT_GREAT_GRANDFATHER',
        who: 'Kỵ ông (kèm nhánh nội/ngoại)',
        fallback: 'kỵ ông',
      },
      {
        term: 'GREAT_GREAT_GRANDMOTHER',
        who: 'Kỵ bà (kèm nhánh nội/ngoại)',
        fallback: 'kỵ bà',
      },
    ],
  },
  {
    id: 'couple',
    title: 'Vợ chồng',
    terms: [
      {
        term: 'HUSBAND',
        who: 'Chồng',
        fallback: 'chồng',
      },
      {
        term: 'WIFE',
        who: 'Vợ',
        fallback: 'vợ',
      },
      {
        term: 'PARTNER',
        who: 'Bạn đời (quan hệ bạn đời)',
        fallback: 'bạn đời',
      },
    ],
  },
  {
    id: 'siblings',
    title: 'Anh chị em',
    terms: [
      {
        term: 'OLDER_BROTHER',
        who: 'Anh trai',
        fallback: 'anh',
      },
      {
        term: 'OLDER_SISTER',
        who: 'Chị gái',
        fallback: 'chị',
      },
      {
        term: 'YOUNGER_BROTHER',
        who: 'Em trai',
        fallback: 'em',
      },
      {
        term: 'YOUNGER_SISTER',
        who: 'Em gái',
        fallback: 'em',
      },
    ],
  },
  {
    id: 'descendants',
    title: 'Con cháu',
    terms: [
      {
        term: 'CHILD',
        who: 'Con (cách gọi chung)',
        fallback: 'con',
      },
      {
        term: 'SON',
        who: 'Con trai',
        fallback: 'con',
      },
      {
        term: 'DAUGHTER',
        who: 'Con gái',
        fallback: 'con',
      },
      {
        term: 'GRANDCHILD',
        who: 'Cháu (cháu nội/ngoại)',
        fallback: 'cháu',
      },
      {
        term: 'GREAT_GRANDCHILD',
        who: 'Chắt',
        fallback: 'chắt',
      },
      {
        term: 'GREAT_GREAT_GRANDCHILD',
        who: 'Chút',
        fallback: 'chút',
      },
      {
        term: 'GREAT_GREAT_GREAT_GRANDCHILD',
        who: 'Chít',
        fallback: 'chít',
      },
    ],
  },
  {
    id: 'paternal',
    title: 'Bên nội',
    terms: [
      {
        term: 'PATERNAL_OLDER_BROTHER',
        who: 'Anh trai của cha',
        fallback: null,
      },
      {
        term: 'PATERNAL_OLDER_BROTHER_SPOUSE',
        who: 'Vợ của anh trai cha',
        fallback: null,
      },
      {
        term: 'PATERNAL_YOUNGER_BROTHER',
        who: 'Em trai của cha',
        fallback: null,
      },
      {
        term: 'PATERNAL_YOUNGER_BROTHER_SPOUSE',
        who: 'Vợ của em trai cha',
        fallback: null,
      },
      {
        term: 'PATERNAL_OLDER_SISTER',
        who: 'Chị gái của cha',
        fallback: null,
      },
      {
        term: 'PATERNAL_OLDER_SISTER_SPOUSE',
        who: 'Chồng của chị gái cha',
        fallback: null,
      },
      {
        term: 'PATERNAL_YOUNGER_SISTER',
        who: 'Em gái của cha',
        fallback: null,
      },
      {
        term: 'PATERNAL_YOUNGER_SISTER_SPOUSE',
        who: 'Chồng của em gái cha',
        fallback: null,
      },
    ],
  },
  {
    id: 'maternal',
    title: 'Bên ngoại',
    terms: [
      {
        term: 'MATERNAL_OLDER_BROTHER',
        who: 'Anh trai của mẹ',
        fallback: null,
      },
      {
        term: 'MATERNAL_OLDER_BROTHER_SPOUSE',
        who: 'Vợ của anh trai mẹ',
        fallback: null,
      },
      {
        term: 'MATERNAL_YOUNGER_BROTHER',
        who: 'Em trai của mẹ',
        fallback: null,
      },
      {
        term: 'MATERNAL_YOUNGER_BROTHER_SPOUSE',
        who: 'Vợ của em trai mẹ',
        fallback: null,
      },
      {
        term: 'MATERNAL_OLDER_SISTER',
        who: 'Chị gái của mẹ',
        fallback: null,
      },
      {
        term: 'MATERNAL_OLDER_SISTER_SPOUSE',
        who: 'Chồng của chị gái mẹ',
        fallback: null,
      },
      {
        term: 'MATERNAL_YOUNGER_SISTER',
        who: 'Em gái của mẹ',
        fallback: null,
      },
      {
        term: 'MATERNAL_YOUNGER_SISTER_SPOUSE',
        who: 'Chồng của em gái mẹ',
        fallback: null,
      },
    ],
  },
  {
    id: 'inlaws',
    title: 'Cha mẹ & con dâu rể',
    terms: [
      {
        term: 'HUSBAND_FATHER',
        who: 'Cha chồng',
        fallback: 'bố chồng',
      },
      {
        term: 'HUSBAND_MOTHER',
        who: 'Mẹ chồng',
        fallback: 'mẹ chồng',
      },
      {
        term: 'WIFE_FATHER',
        who: 'Cha vợ',
        fallback: 'bố vợ',
      },
      {
        term: 'WIFE_MOTHER',
        who: 'Mẹ vợ',
        fallback: 'mẹ vợ',
      },
      {
        term: 'SON_IN_LAW',
        who: 'Con rể',
        fallback: 'con rể',
      },
      {
        term: 'DAUGHTER_IN_LAW',
        who: 'Con dâu',
        fallback: 'con dâu',
      },
      {
        term: 'GRANDSON_IN_LAW',
        who: 'Cháu rể',
        fallback: 'cháu rể',
      },
      {
        term: 'GRANDDAUGHTER_IN_LAW',
        who: 'Cháu dâu',
        fallback: 'cháu dâu',
      },
    ],
  },
  {
    id: 'affinalSiblings',
    title: 'Anh chị em dâu rể',
    terms: [
      {
        term: 'OLDER_BROTHER_WIFE',
        who: 'Vợ của anh trai',
        fallback: 'vợ của anh',
      },
      {
        term: 'YOUNGER_BROTHER_WIFE',
        who: 'Vợ của em trai',
        fallback: 'vợ của em',
      },
      {
        term: 'OLDER_SISTER_HUSBAND',
        who: 'Chồng của chị gái',
        fallback: 'chồng của chị',
      },
      {
        term: 'YOUNGER_SISTER_HUSBAND',
        who: 'Chồng của em gái',
        fallback: 'chồng của em',
      },
      {
        term: 'HUSBAND_OLDER_BROTHER',
        who: 'Anh trai của chồng',
        fallback: 'anh của chồng',
      },
      {
        term: 'HUSBAND_OLDER_SISTER',
        who: 'Chị gái của chồng',
        fallback: 'chị của chồng',
      },
      {
        term: 'HUSBAND_YOUNGER_BROTHER',
        who: 'Em trai của chồng',
        fallback: 'em của chồng',
      },
      {
        term: 'HUSBAND_YOUNGER_SISTER',
        who: 'Em gái của chồng',
        fallback: 'em của chồng',
      },
      {
        term: 'WIFE_OLDER_BROTHER',
        who: 'Anh trai của vợ',
        fallback: 'anh của vợ',
      },
      {
        term: 'WIFE_OLDER_SISTER',
        who: 'Chị gái của vợ',
        fallback: 'chị của vợ',
      },
      {
        term: 'WIFE_YOUNGER_BROTHER',
        who: 'Em trai của vợ',
        fallback: 'em của vợ',
      },
      {
        term: 'WIFE_YOUNGER_SISTER',
        who: 'Em gái của vợ',
        fallback: 'em của vợ',
      },
    ],
  },
  {
    id: 'cousins',
    title: 'Anh em họ & cháu gọi cô/chú',
    terms: [
      {
        term: 'COUSIN_OLDER_BROTHER',
        who: 'Anh họ',
        fallback: 'anh họ',
      },
      {
        term: 'COUSIN_OLDER_SISTER',
        who: 'Chị họ',
        fallback: 'chị họ',
      },
      {
        term: 'COUSIN_YOUNGER_BROTHER',
        who: 'Em họ (nam)',
        fallback: 'em họ',
      },
      {
        term: 'COUSIN_YOUNGER_SISTER',
        who: 'Em họ (nữ)',
        fallback: 'em họ',
      },
      {
        term: 'NIECE_NEPHEW',
        who: 'Cháu (con của anh/chị/em)',
        fallback: 'cháu',
      },
    ],
  },
] as const;
export type KinshipTerm = (typeof kinshipGroups)[number]['terms'][number]['term'];
