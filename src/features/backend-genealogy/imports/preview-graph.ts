import { layoutFamily } from '@/features/backend-genealogy/family-layout';
import {
  relationshipTypeSchema,
  type BackendEdge,
  type BackendNode,
} from '@/features/backend-workspace/model';
import type { ImportPreview, ImportRequest } from './repository';

/** Build the import drawing from the same household layout used by Cây gia phả. */
export function buildImportGraph(preview: ImportPreview, item: ImportRequest) {
  const projected = preview.projection?.members ?? [];
  const projectedByTarget = new Map(projected.map((person) => [person.targetId, person]));
  const targetPeople = item.manifest?.targetPeople ?? [];
  const targetById = new Map(targetPeople.map((person) => [person.id, person]));
  const names = new Map<number, string>();
  for (const person of targetPeople) {
    if (!person.unavailable) names.set(person.id, person.fullName || 'Chưa rõ tên');
  }
  for (const person of projected) {
    names.set(
      person.targetId,
      person.profile.fullName || targetById.get(person.targetId)?.fullName || 'Chưa rõ tên',
    );
  }

  const edgeKeys = new Set<string>();
  const edges: BackendEdge[] = [];
  const addEdge = (from: number, to: number, type: string, id: number) => {
    const parsed = relationshipTypeSchema.safeParse(type);
    if (!parsed.success || !names.has(from) || !names.has(to)) return;
    const pair =
      parsed.data === 'SPOUSE' || parsed.data === 'PARTNER'
        ? [Math.min(from, to), Math.max(from, to)]
        : [from, to];
    const key = `${pair[0]}:${pair[1]}:${parsed.data}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ id, version: 0, fromMemberId: from, toMemberId: to, type: parsed.data });
  };
  for (const edge of item.manifest?.targetEdges ?? []) {
    addEdge(edge.fromMemberId, edge.toMemberId, edge.type, edge.id);
  }
  for (const [index, edge] of (preview.projection?.relationships ?? []).entries()) {
    addEdge(edge.from, edge.to, edge.type, -(index + 1));
  }
  const nodes: BackendNode[] = Array.from(names, ([id, fullName]) => {
    const original = targetById.get(id);
    const projectedPerson = projectedByTarget.get(id);
    const birthDate = projectedPerson?.profile.birthDate ?? original?.birthDate;
    return {
      id,
      fullName,
      gender: 'UNKNOWN',
      archived: false,
      birthYear: birthDate?.year ?? null,
      earliestBirth: birthDate?.rangeStart ?? undefined,
      latestBirth: birthDate?.rangeEnd ?? undefined,
    };
  });
  return { layout: layoutFamily({ nodes, edges }), projectedByTarget, targetById };
}
