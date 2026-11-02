import type { RelationshipInput } from '@/features/backend-genealogy/model';
import { draftToDate, emptyDateDraft, solarBound, type DateDraft } from './date-draft';

/**
 * How a parent link or a marriage is recorded, shared by the profile form and the quick boxes
 * on the tree, so both send the same relationship and check the same dates.
 */
export type PartnershipState = NonNullable<RelationshipInput['partnershipState']>;
export type ParentageKind = NonNullable<RelationshipInput['parentageKind']>;
export type ParentRole = 'FATHER' | 'MOTHER';

export const DEFAULT_RELATION_SOURCE = 'Quản trị viên dòng họ ghi nhận';

export const partnershipStates: PartnershipState[] = [
  'ACTIVE',
  'DIVORCED',
  'SEPARATED',
  'WIDOWED',
  'ANNULLED',
  'ENDED',
  'UNKNOWN',
];
/** States that have ended: only these carry an end date. */
export const endedStates = new Set<PartnershipState>([
  'DIVORCED',
  'SEPARATED',
  'WIDOWED',
  'ANNULLED',
  'ENDED',
]);
export const endLabels: Partial<Record<PartnershipState, string>> = {
  DIVORCED: 'Ngày ly hôn',
  SEPARATED: 'Ngày ly thân',
  ANNULLED: 'Ngày hủy hôn',
};
export const parentKindChoices: Record<ParentageKind, string> = {
  BIOLOGICAL: 'Con ruột',
  ADOPTIVE: 'Con nuôi',
  LEGAL: 'Con theo quyết định pháp lý',
};

export type ParentTerms = { parentKind: ParentageKind; parentFrom: DateDraft };
export type SpouseTerms = {
  spouseType: 'SPOUSE' | 'PARTNER';
  spouseState: PartnershipState;
  spouseFrom: DateDraft;
  spouseUntil: DateDraft;
};
export const initialParentTerms = (): ParentTerms => ({
  parentKind: 'BIOLOGICAL',
  parentFrom: emptyDateDraft(),
});
export const initialSpouseTerms = (): SpouseTerms => ({
  spouseType: 'SPOUSE',
  spouseState: 'ACTIVE',
  spouseFrom: emptyDateDraft(),
  spouseUntil: emptyDateDraft(),
});

export type RelationPlan = { key: string; title: string; input: RelationshipInput };

/** A parent–child link; an adoption or legal parentage may carry the day it began. */
export function parentPlan({
  parentId,
  childId,
  role,
  terms,
  sourceNote,
  title,
}: {
  parentId: number;
  childId: number;
  role: ParentRole;
  terms: ParentTerms;
  sourceNote: string;
  title: string;
}): RelationPlan {
  const validFrom =
    terms.parentKind !== 'BIOLOGICAL' ? draftToDate(terms.parentFrom, 'Ngày nhận') : null;
  return {
    key: role,
    title: title.replace(/\s+/g, ' '),
    input: {
      fromMemberId: parentId,
      toMemberId: childId,
      relationshipType: 'PARENT_CHILD',
      parentageKind: terms.parentKind,
      parentRole: role,
      visibility: 'MEMBERS_ONLY',
      status: 'ACCEPTED',
      sourceNote,
      ...(validFrom ? { validFrom } : {}),
    },
  };
}

/** A marriage or partnership: an end date only when it has ended, and never before its start. */
export function spousePlan({
  fromId,
  toId,
  terms,
  sourceNote,
  title,
}: {
  fromId: number;
  toId: number;
  terms: SpouseTerms;
  sourceNote: string;
  title: string;
}): RelationPlan {
  const ended = endedStates.has(terms.spouseState);
  const validFrom = draftToDate(
    terms.spouseFrom,
    terms.spouseType === 'SPOUSE' ? 'Ngày cưới' : 'Ngày bắt đầu',
  );
  const validUntil = ended
    ? draftToDate(terms.spouseUntil, endLabels[terms.spouseState] ?? 'Ngày kết thúc')
    : null;
  const start = solarBound(validFrom, false);
  const end = solarBound(validUntil, true);
  if (start != null && end != null && end < start)
    throw new Error('Ngày kết thúc hôn phối phải sau ngày bắt đầu.');
  return {
    key: 'SPOUSE',
    title,
    input: {
      fromMemberId: fromId,
      toMemberId: toId,
      relationshipType: terms.spouseType,
      partnershipState: terms.spouseState,
      visibility: 'MEMBERS_ONLY',
      status: 'ACCEPTED',
      sourceNote,
      ...(validFrom ? { validFrom } : {}),
      ...(validUntil ? { validUntil } : {}),
    },
  };
}

export const parentWord = (role: ParentRole) => (role === 'FATHER' ? 'cha' : 'mẹ');
export const unionWord = (terms: SpouseTerms) =>
  terms.spouseType === 'SPOUSE' ? 'hôn phối' : 'chung sống';
