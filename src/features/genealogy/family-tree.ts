import type { Member } from '@/features/members/types';

export interface FamilyNode {
  member: Member;
  spouse?: Member;
  children: FamilyNode[];
}

export function fitTreeZoom(
  viewportWidth: number,
  viewportHeight: number,
  treeWidth: number,
  treeHeight: number,
) {
  if (
    [viewportWidth, viewportHeight, treeWidth, treeHeight].some(
      (value) => !Number.isFinite(value) || value <= 0,
    )
  )
    return 1;
  return Math.max(
    0.1,
    Math.min(1.5, (viewportWidth - 32) / treeWidth, (viewportHeight - 32) / treeHeight),
  );
}

/** Group known spouses and nest children under their recorded parents. */
export function buildFamilyForest(members: Member[]): FamilyNode[] {
  const byId = new Map(members.map((member) => [member.id, member]));
  const covered = new Set<string>();
  const sortMembers = (left: Member, right: Member) =>
    left.generation - right.generation ||
    left.birthDate.localeCompare(right.birthDate) ||
    left.fullName.localeCompare(right.fullName);
  const sorted = [...members].sort(sortMembers);
  const knownParent = (member: Member) =>
    Boolean(
      (member.fatherId && byId.has(member.fatherId)) ||
      (member.motherId && byId.has(member.motherId)),
    );
  const spouseOf = (member: Member) => {
    const direct = member.spouseId && byId.get(member.spouseId);
    return direct && direct.id !== member.id
      ? direct
      : sorted.find((person) => person.id !== member.id && person.spouseId === member.id);
  };
  const makeNode = (member: Member): FamilyNode => {
    covered.add(member.id);
    const possibleSpouse = spouseOf(member);
    const spouse = possibleSpouse && !covered.has(possibleSpouse.id) ? possibleSpouse : undefined;
    if (spouse) covered.add(spouse.id);
    const household = new Set([member.id, spouse?.id].filter((id): id is string => Boolean(id)));
    const children: FamilyNode[] = [];
    for (const person of sorted) {
      if (
        !covered.has(person.id) &&
        ((person.fatherId && household.has(person.fatherId)) ||
          (person.motherId && household.has(person.motherId)))
      )
        children.push(makeNode(person));
    }
    return { member, spouse, children };
  };

  const roots = sorted.filter((member) => {
    const spouse = spouseOf(member);
    return !knownParent(member) && !(spouse && knownParent(spouse));
  });
  const forest: FamilyNode[] = [];
  for (const member of [...roots, ...sorted]) {
    if (!covered.has(member.id)) forest.push(makeNode(member));
  }
  return forest;
}
