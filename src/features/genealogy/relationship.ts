import type { Member } from '@/features/members/types';

export type RelationshipKind = 'father' | 'mother' | 'child' | 'spouse';

export interface RelationshipStep {
  from: Member;
  to: Member;
  kind: RelationshipKind;
  label: string;
}

export interface RelationshipResult {
  people: Member[];
  steps: RelationshipStep[];
  label: string;
}

interface Edge {
  toId: string;
  kind: RelationshipKind;
}

function stepLabel(kind: RelationshipKind, person: Member): string {
  if (kind === 'father') return 'Cha';
  if (kind === 'mother') return 'Mẹ';
  if (kind === 'child')
    return person.gender === 'male' ? 'Con trai' : person.gender === 'female' ? 'Con gái' : 'Con';
  return person.gender === 'male' ? 'Chồng' : person.gender === 'female' ? 'Vợ' : 'Vợ/chồng';
}

function siblingLabel(from: Member, to: Member): string {
  const prefix =
    to.birthDate < from.birthDate ? 'Anh/chị' : to.birthDate > from.birthDate ? 'Em' : 'Anh/chị/em';
  if (prefix === 'Anh/chị/em') return prefix;
  if (to.gender === 'male') return prefix === 'Em' ? 'Em trai' : 'Anh trai';
  if (to.gender === 'female') return prefix === 'Em' ? 'Em gái' : 'Chị gái';
  return prefix;
}

function relationshipLabel(people: Member[], steps: RelationshipStep[]): string {
  if (steps.length === 0) return 'Cùng một người';
  if (steps.length === 1) return steps[0].label;

  const kinds = steps.map((step) => step.kind);
  const target = people[people.length - 1];
  const isParent = (kind: RelationshipKind) => kind === 'father' || kind === 'mother';

  if (steps.length === 2) {
    if (isParent(kinds[0]) && isParent(kinds[1])) {
      const side = kinds[0] === 'father' ? 'nội' : 'ngoại';
      return `${kinds[1] === 'father' ? 'Ông' : 'Bà'} ${side}`;
    }
    if (kinds[0] === 'child' && kinds[1] === 'child') {
      const child = people[1];
      return child.gender === 'male'
        ? 'Cháu nội'
        : child.gender === 'female'
          ? 'Cháu ngoại'
          : 'Cháu';
    }
    if (isParent(kinds[0]) && kinds[1] === 'child') return siblingLabel(people[0], target);
    if (kinds[0] === 'child' && isParent(kinds[1])) return 'Cùng là cha mẹ của một người con';
    if (kinds[0] === 'spouse' && isParent(kinds[1]))
      return `${kinds[1] === 'father' ? 'Cha' : 'Mẹ'} vợ/chồng`;
    if (isParent(kinds[0]) && kinds[1] === 'spouse')
      return `Vợ/chồng của ${kinds[0] === 'father' ? 'cha' : 'mẹ'}`;
    if (kinds[0] === 'spouse' && kinds[1] === 'child') return 'Con của vợ/chồng';
    if (kinds[0] === 'child' && kinds[1] === 'spouse') return 'Vợ/chồng của con';
  }

  if (steps.length === 3) {
    if (isParent(kinds[0]) && isParent(kinds[1]) && kinds[2] === 'child') {
      return `Anh/chị/em của ${kinds[0] === 'father' ? 'cha' : 'mẹ'}`;
    }
    if (isParent(kinds[0]) && kinds[1] === 'child' && kinds[2] === 'child') {
      return 'Con của anh/chị/em';
    }
  }

  if (
    steps.length === 4 &&
    isParent(kinds[0]) &&
    isParent(kinds[1]) &&
    kinds[2] === 'child' &&
    kinds[3] === 'child'
  ) {
    return 'Anh/chị/em họ';
  }
  if (kinds.every(isParent)) return 'Tổ tiên';
  if (kinds.every((kind) => kind === 'child')) return 'Hậu duệ';
  return kinds.includes('spouse') ? 'Liên hệ qua hôn nhân' : 'Liên hệ qua gia đình';
}

/** Find the shortest recorded family path. Unknown or disconnected records return null. */
export function findRelationship(
  members: Member[],
  fromId: string,
  toId: string,
): RelationshipResult | null {
  const byId = new Map(members.map((member) => [member.id, member]));
  if (!byId.has(fromId) || !byId.has(toId)) return null;

  const adjacency = new Map<string, Edge[]>(members.map((member) => [member.id, []]));
  const addEdge = (from: string, to: string | undefined, kind: RelationshipKind) => {
    if (!to || from === to || !byId.has(from) || !byId.has(to)) return;
    const edges = adjacency.get(from)!;
    if (!edges.some((edge) => edge.toId === to && edge.kind === kind))
      edges.push({ toId: to, kind });
  };

  for (const member of members) {
    addEdge(member.id, member.fatherId, 'father');
    addEdge(member.fatherId ?? '', member.id, 'child');
    addEdge(member.id, member.motherId, 'mother');
    addEdge(member.motherId ?? '', member.id, 'child');
    addEdge(member.id, member.spouseId, 'spouse');
    if (member.spouseId) addEdge(member.spouseId, member.id, 'spouse');
  }

  const queue = [fromId];
  const visited = new Set([fromId]);
  const previous = new Map<string, { id: string; kind: RelationshipKind }>();
  for (let index = 0; index < queue.length && !visited.has(toId); index += 1) {
    const current = queue[index];
    for (const edge of adjacency.get(current) ?? []) {
      if (visited.has(edge.toId)) continue;
      visited.add(edge.toId);
      previous.set(edge.toId, { id: current, kind: edge.kind });
      queue.push(edge.toId);
      if (edge.toId === toId) break;
    }
  }
  if (!visited.has(toId)) return null;

  const reversed: RelationshipStep[] = [];
  for (let current = toId; current !== fromId;) {
    const prior = previous.get(current)!;
    const from = byId.get(prior.id)!;
    const to = byId.get(current)!;
    reversed.push({ from, to, kind: prior.kind, label: stepLabel(prior.kind, to) });
    current = prior.id;
  }
  const steps = reversed.reverse();
  const people = [byId.get(fromId)!, ...steps.map((step) => step.to)];
  return { people, steps, label: relationshipLabel(people, steps) };
}
