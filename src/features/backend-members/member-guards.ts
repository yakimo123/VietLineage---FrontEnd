import type { BackendGraph, BackendNode, GenealogyDate } from '@/features/backend-workspace/model';

export type ParentRoleCheck = 'FATHER' | 'MOTHER' | 'UNSPECIFIED';

/** Manual generation level cap when no parent exists on the tree. */
export const MAX_MANUAL_GENERATION = 50;

/**
 * Fathers cannot be recorded as FEMALE; mothers cannot be recorded as MALE.
 * Unknown/other genders remain eligible so incomplete historical records are never blocked.
 */
export function isAllowedParentGender(
  gender: string | null | undefined,
  role: ParentRoleCheck | null | undefined,
): boolean {
  if (role === 'FATHER') return gender !== 'FEMALE';
  if (role === 'MOTHER') return gender !== 'MALE';
  return true;
}

/**
 * Returns a plain Vietnamese blocking error if the selected person's recorded gender contradicts
 * the chosen parent role (FATHER vs MOTHER), or an empty string when valid.
 */
export function parentGenderError(
  node: Pick<BackendNode, 'fullName' | 'gender'> | null | undefined,
  role: ParentRoleCheck | null | undefined,
): string {
  if (!node || !role || role === 'UNSPECIFIED') return '';
  if (role === 'FATHER' && node.gender === 'FEMALE')
    return `${node.fullName} đang ghi là Nữ — không thể chọn làm Cha. Hãy sửa giới tính trong hồ sơ trước, hoặc chọn ở ô Mẹ.`;
  if (role === 'MOTHER' && node.gender === 'MALE')
    return `${node.fullName} đang ghi là Nam — không thể chọn làm Mẹ. Hãy sửa giới tính trong hồ sơ trước, hoặc chọn ở ô Cha.`;
  return '';
}

/**
 * Collects member IDs that cannot be offered as a spouse of `memberId`:
 * self, chosen/existing parents, existing partners, children, siblings, and partners of the chosen
 * father/mother (so a child's spouse picker never suggests their parent's spouse).
 */
export function ineligibleSpouseIds(
  graph: BackendGraph | null | undefined,
  memberId: number | null,
  draftFatherId: number | null,
  draftMotherId: number | null,
): number[] {
  const blocked = new Set<number>();
  if (memberId !== null) blocked.add(memberId);
  if (draftFatherId !== null) blocked.add(draftFatherId);
  if (draftMotherId !== null) blocked.add(draftMotherId);
  if (!graph) return [...blocked];

  const parentIds = new Set<number>();
  if (draftFatherId !== null) parentIds.add(draftFatherId);
  if (draftMotherId !== null) parentIds.add(draftMotherId);

  for (const edge of graph.edges) {
    if (memberId !== null) {
      if (edge.type === 'PARENT_CHILD' && edge.toMemberId === memberId) {
        blocked.add(edge.fromMemberId);
        parentIds.add(edge.fromMemberId);
      }
      if (edge.type === 'PARENT_CHILD' && edge.fromMemberId === memberId) {
        blocked.add(edge.toMemberId);
      }
      if (edge.type === 'SPOUSE' || edge.type === 'PARTNER') {
        if (edge.fromMemberId === memberId) blocked.add(edge.toMemberId);
        if (edge.toMemberId === memberId) blocked.add(edge.fromMemberId);
      }
    }
  }

  // Exclude siblings (children of any chosen/existing parent) and partners of chosen/existing parents.
  for (const edge of graph.edges) {
    if (edge.type === 'PARENT_CHILD' && parentIds.has(edge.fromMemberId)) {
      blocked.add(edge.toMemberId);
    }
    if (edge.type === 'SPOUSE' || edge.type === 'PARTNER') {
      if (parentIds.has(edge.fromMemberId)) blocked.add(edge.toMemberId);
      if (parentIds.has(edge.toMemberId)) blocked.add(edge.fromMemberId);
    }
  }

  return [...blocked];
}

/**
 * Returns every descendant ID of `rootId` reachable via PARENT_CHILD edges, used to prevent
 * selecting a descendant as a parent before sending any write to the server.
 */
export function descendantIdsOf(
  graph: BackendGraph | null | undefined,
  rootId: number | null,
): Set<number> {
  const result = new Set<number>();
  if (!graph || rootId === null) return result;
  const childrenByParent = new Map<number, number[]>();
  for (const edge of graph.edges) {
    if (edge.type !== 'PARENT_CHILD') continue;
    const list = childrenByParent.get(edge.fromMemberId) ?? [];
    list.push(edge.toMemberId);
    childrenByParent.set(edge.fromMemberId, list);
  }
  const stack = [rootId];
  while (stack.length) {
    const current = stack.pop()!;
    for (const childId of childrenByParent.get(current) ?? []) {
      if (result.has(childId)) continue;
      result.add(childId);
      stack.push(childId);
    }
  }
  return result;
}

/**
 * Checks basic parent-child chronological sanity (parent must be born before child when both years
 * are recorded) and ancestry cycle safety before creating or updating a member, preventing orphans.
 */
export function validateParentLinksBeforeSave({
  childId,
  childBirth,
  parents,
  graph,
}: {
  childId?: number | null;
  childBirth: GenealogyDate | null | undefined;
  parents: Array<{ node: BackendNode; role: ParentRoleCheck }>;
  graph?: BackendGraph | null;
}): void {
  const descendants = childId != null ? descendantIdsOf(graph, childId) : null;
  for (const { node, role } of parents) {
    const genderProblem = parentGenderError(node, role);
    if (genderProblem) throw new Error(genderProblem);
    if (descendants?.has(node.id))
      throw new Error(
        `Quan hệ gia đình: ${node.fullName} đang là hậu duệ của hồ sơ này nên không thể làm ${role === 'MOTHER' ? 'mẹ' : 'cha'}.`,
      );
    if (childBirth?.year != null && node.birthYear != null && node.birthYear >= childBirth.year) {
      throw new Error(
        `Quan hệ gia đình: ${node.fullName} (sinh năm ${node.birthYear}) phải sinh trước người con (sinh năm ${childBirth.year}).`,
      );
    }
  }
}
