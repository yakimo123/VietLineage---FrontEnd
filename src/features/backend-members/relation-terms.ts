import type { RelationshipInput } from '@/features/backend-genealogy/model';
import {
  emptyHistory,
  historyFields,
  type HistoryChoice,
} from '@/features/backend-genealogy/relationship-review';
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
  spouseHistory?: HistoryChoice;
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
  spouseHistory: emptyHistory(),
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
  otherParentId,
}: {
  parentId: number;
  childId: number;
  role: ParentRole;
  terms: ParentTerms;
  sourceNote: string;
  title: string;
  /** A biological child's other parent, already this parent's partner (see childParentPlans). */
  otherParentId?: number;
}): RelationPlan {
  const biological = terms.parentKind === 'BIOLOGICAL';
  const validFrom = !biological ? draftToDate(terms.parentFrom, 'Ngày nhận') : null;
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
      ...(biological && otherParentId ? { otherParentId } : {}),
    },
  };
}

export type ParentChoice = { id: number; role: ParentRole };
export type KnownParent = { id: number; role: ParentRole | 'UNSPECIFIED' };

/** Whether two people are recorded as partners (married or living together) on the tree. */
export const partneredOn =
  (edges: readonly { type: string; fromMemberId: number; toMemberId: number }[]) =>
  (a: number, b: number) =>
    edges.some(
      (edge) =>
        (edge.type === 'SPOUSE' || edge.type === 'PARTNER') &&
        ((edge.fromMemberId === a && edge.toMemberId === b) ||
          (edge.fromMemberId === b && edge.toMemberId === a)),
    );

/**
 * The links that record a child's parents. Since BE cc80755 a biological child is saved in one
 * request naming both parents, who must already be partners on the tree; the server then adds the
 * second parent's link itself. With one parent chosen, the other may be a biological parent the
 * child already has. Adoptive and legal parents stay one link each, and either may be unknown.
 */
export function childParentPlans({
  childId,
  childName,
  chosen,
  existing = [],
  partnered,
  nameOf,
  terms,
  sourceNote,
}: {
  childId: number;
  childName: string;
  /** The parents linked now. */
  chosen: ParentChoice[];
  /** The child's biological parents already on the tree. */
  existing?: KnownParent[];
  partnered: (a: number, b: number) => boolean;
  nameOf: (memberId: number) => string;
  terms: ParentTerms;
  sourceNote: string;
}): RelationPlan[] {
  // `added` is the other parent when both are linked now: the title then names both.
  const plan = (parent: ParentChoice, otherParentId?: number, added?: ParentChoice) =>
    parentPlan({
      parentId: parent.id,
      childId,
      role: parent.role,
      terms,
      sourceNote,
      otherParentId,
      title: `Thêm ${[parent, ...(added ? [added] : [])]
        .map(({ id, role }) => `${parentWord(role)} ${nameOf(id)}`)
        .join(' và ')} cho ${childName}`,
    });
  if (terms.parentKind !== 'BIOLOGICAL') return chosen.map((parent) => plan(parent));
  const [first, second] = chosen;
  if (!first) return [];
  const notPartners = (a: number, b: number) =>
    new Error(
      `${nameOf(a)} và ${nameOf(b)} chưa được ghi là vợ chồng trên cây. Con ruột cần cha mẹ đã là vợ chồng: hãy ghi hôn phối của hai người trước.`,
    );
  if (second) {
    if (!partnered(first.id, second.id)) throw notPartners(first.id, second.id);
    return [plan(first, second.id, second)];
  }
  const others = existing.filter((parent) => parent.id !== first.id && parent.role !== first.role);
  const other = others.find((parent) => partnered(first.id, parent.id));
  // The child already has that parent's link, so the server adds none; naming them is enough.
  if (other) return [plan(first, other.id)];
  if (others[0]) throw notPartners(first.id, others[0].id);
  throw new Error(
    `Con ruột cần có đủ cả cha và mẹ. Hãy chọn thêm ${first.role === 'FATHER' ? 'mẹ' : 'cha'} (người đã là vợ/chồng của ${nameOf(first.id)} trên cây); chưa biết thì thêm con từ cây và chọn “Chưa rõ tên”.`,
  );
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
  const input: RelationshipInput = {
    fromMemberId: fromId,
    toMemberId: toId,
    relationshipType: terms.spouseType,
    partnershipState: terms.spouseState,
    visibility: 'MEMBERS_ONLY',
    status: 'ACCEPTED',
    sourceNote,
    ...(validFrom ? { validFrom } : {}),
    ...(validUntil ? { validUntil } : {}),
  };
  return {
    key: 'SPOUSE',
    title,
    input: { ...input, ...historyFields(terms.spouseHistory ?? emptyHistory(), input) },
  };
}

/** A confirmation belongs to the pair and source currently being edited. */
export function resetSpouseConfirmation<T extends SpouseTerms>(previous: T, patch: Partial<T>): T {
  const material = [
    'spouseId',
    'spouseType',
    'spouseState',
    'spouseFrom',
    'spouseUntil',
    'relationSource',
  ];
  return {
    ...previous,
    ...patch,
    ...(previous.spouseHistory && material.some((key) => key in patch)
      ? { spouseHistory: { ...previous.spouseHistory, confirmed: false } }
      : {}),
  };
}

export const parentWord = (role: ParentRole) => (role === 'FATHER' ? 'cha' : 'mẹ');
export const unionWord = (terms: SpouseTerms) =>
  terms.spouseType === 'SPOUSE' ? 'hôn phối' : 'chung sống';
