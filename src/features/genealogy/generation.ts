import type { Member } from '@/features/members/types';
import { normalizeSearch } from '@/features/members/data';

export type LineageSide = 'paternal' | 'maternal';

/** Follow the selected side explicitly; missing father data must not become a maternal line. */
export function traceLineage(members: Member[], memberId: string, side: LineageSide) {
  const byId = new Map(members.map((member) => [member.id, member]));
  const people: Member[] = [];
  const visited = new Set<string>();
  let current = byId.get(memberId);
  let first = true;
  while (current) {
    if (visited.has(current.id)) return { people: people.reverse(), cyclic: true };
    visited.add(current.id);
    people.push(current);
    const parentId = first && side === 'maternal' ? current.motherId : current.fatherId;
    current = parentId ? byId.get(parentId) : undefined;
    first = false;
  }
  return { people: people.reverse(), cyclic: false };
}

/** Relative blood-line levels, not the stored clan ordinal and never inferred from marriage. */
export function descendantLevels(members: Member[], rootId: string): Map<string, number> {
  if (!members.some((member) => member.id === rootId)) return new Map();
  const levels = new Map<string, number>([[rootId, 0]]);
  const ambiguous = new Set<string>();
  const queue = [rootId];
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index];
    for (const child of members) {
      if (child.fatherId !== id && child.motherId !== id) continue;
      const level = levels.get(id)! + 1;
      if (levels.has(child.id)) {
        if (levels.get(child.id) !== level) ambiguous.add(child.id);
      } else {
        levels.set(child.id, level);
        queue.push(child.id);
      }
    }
  }
  // Inconsistent/cyclic upstream links also make downstream levels unreliable.
  const invalid = [...ambiguous];
  for (let index = 0; index < invalid.length; index += 1) {
    for (const child of members) {
      if (
        (child.fatherId === invalid[index] || child.motherId === invalid[index]) &&
        !ambiguous.has(child.id)
      ) {
        ambiguous.add(child.id);
        invalid.push(child.id);
      }
    }
  }
  for (const id of ambiguous) levels.delete(id);
  return levels;
}

export function formatRelativeGeneration(level: number | undefined) {
  return level === undefined ? 'Chưa xác định' : level === 0 ? 'Thế hệ gốc' : `Thế hệ +${level}`;
}

export interface GenerationFilters {
  query: string;
  ordinal: string;
  relativeLevel: string;
  anchorId: string;
}

/** Stored clan ordinals and relative blood-line levels are deliberately independent filters. */
export function filterGenerationMembers(members: Member[], filters: GenerationFilters) {
  const query = normalizeSearch(filters.query);
  const levels = descendantLevels(members, filters.anchorId);
  return members.filter(
    (person) =>
      (!query || normalizeSearch(`${person.fullName} VL-${person.id}`).includes(query)) &&
      (!filters.ordinal || person.generation === Number(filters.ordinal)) &&
      (!filters.relativeLevel || levels.get(person.id) === Number(filters.relativeLevel)),
  );
}

/** Find a recorded parent-to-child path from the explicit search anchor, never through spouses. */
export function traceDescendantPath(members: Member[], anchorId: string, memberId: string) {
  const levels = descendantLevels(members, anchorId);
  const anchor = members.find((person) => person.id === anchorId);
  if (!anchor || !levels.has(memberId)) return [];
  const queue: Member[][] = [[anchor]];
  const visited = new Set([anchor.id]);
  for (let index = 0; index < queue.length; index += 1) {
    const path = queue[index];
    const parent = path[path.length - 1];
    if (parent.id === memberId) return path;
    for (const child of members) {
      if (
        (child.fatherId === parent.id || child.motherId === parent.id) &&
        levels.get(child.id) === levels.get(parent.id)! + 1 &&
        !visited.has(child.id)
      ) {
        visited.add(child.id);
        queue.push([...path, child]);
      }
    }
  }
  return [];
}
