import { z } from 'zod';

const idSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const versionSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const optionalText = z.string().nullish();
const optionalDate = z.iso.date().nullish();
export const directionSchema = z.enum(['FAMILY', 'ANCESTORS', 'DESCENDANTS']);
export const lifeStatusSchema = z.enum(['ALIVE', 'DECEASED', 'UNKNOWN', 'MISSING']);
const genderSchema = z.enum(['MALE', 'FEMALE', 'OTHER', 'UNKNOWN']).nullish();
const precisionSchema = z.enum(['DAY', 'MONTH', 'YEAR', 'UNKNOWN']);
const qualifierSchema = z.enum(['EXACT', 'APPROXIMATE', 'BEFORE', 'AFTER', 'RANGE', 'UNKNOWN']);
const calendarSchema = z.enum(['SOLAR', 'LUNAR', 'UNSPECIFIED']);

export const clanSchema = z.object({
  canManageMemberProfiles: z.boolean().optional(),
  canManageEvents: z.boolean().optional(),
  canManagePosts: z.boolean().optional(),
  id: idSchema,
  name: z.string(),
  code: optionalText,
  description: optionalText,
  avatarUrl: optionalText,
  coverUrl: optionalText,
});
export const treeSchema = z.object({
  id: idSchema,
  version: versionSchema,
  clanId: idSchema,
  name: z.string(),
  description: optionalText,
  avatarUrl: optionalText,
  kinshipPolicy: optionalText,
  kinshipVocabulary: optionalText,
  kinshipJuniorAddress: optionalText,
  kinshipTermOverrides: z.record(z.string(), z.string()).nullish(),
  anniversaryLeapPolicy: optionalText,
  anniversaryDay30Policy: optionalText,
});
export function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    content: z.array(item),
    pageNumber: z.number().int().nonnegative(),
    pageSize: z.number().int().positive(),
    totalElements: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
    last: z.boolean(),
  });
}
export const graphNodeSchema = z.object({
  id: idSchema,
  fullName: z.string(),
  avatarUrl: optionalText,
  gender: genderSchema,
  lifeStatus: lifeStatusSchema.nullish(),
  birthYear: z.number().int().nullable().optional(),
  earliestBirth: optionalDate,
  latestBirth: optionalDate,
  earliestDeath: optionalDate,
  latestDeath: optionalDate,
  archived: z.boolean(),
  mergedIntoId: idSchema.nullish(),
});
export const boundsSchema = z.object({
  calendar: calendarSchema,
  precision: precisionSchema,
  qualifier: qualifierSchema,
  earliest: optionalDate,
  latest: optionalDate,
});
export const relationshipTypeSchema = z.enum([
  'PARENT_CHILD',
  'SPOUSE',
  'PARTNER',
  'GUARDIAN',
  'FOSTER_CARE',
  'SIBLING_ASSERTION',
  'ANCESTOR_ASSERTION',
  'ADOPTIVE_PARENT',
  'ADOPTIVE_CHILD',
  'SIBLING',
  'GRANDPARENT_GRANDCHILD',
  'OTHER',
]);
export const graphEdgeSchema = z.object({
  id: idSchema,
  version: versionSchema,
  fromMemberId: idSchema,
  toMemberId: idSchema,
  type: relationshipTypeSchema,
  kind: z.enum(['BIOLOGICAL', 'ADOPTIVE', 'LEGAL']).nullish(),
  role: z.enum(['FATHER', 'MOTHER', 'UNSPECIFIED']).nullish(),
  partnershipState: z
    .enum(['ACTIVE', 'DIVORCED', 'SEPARATED', 'WIDOWED', 'ANNULLED', 'ENDED', 'UNKNOWN'])
    .nullish(),
  episode: optionalText,
  assertedGenerations: z.number().int().positive().nullish(),
  validFrom: boundsSchema.nullish(),
  validUntil: boundsSchema.nullish(),
});
export const graphSchema = z
  .object({
    treeId: idSchema,
    version: versionSchema,
    focusMemberId: idSchema.nullish(),
    direction: directionSchema,
    depth: z.number().int().nonnegative(),
    nodes: z.array(graphNodeSchema),
    edges: z.array(graphEdgeSchema),
    limitReached: z.boolean(),
    hasMore: z.boolean(),
    completeness: z.enum(['SCOPE_COMPLETE', 'LIMIT_REACHED']),
  })
  .superRefine((graph, context) => {
    const ids = new Set(graph.nodes.map((node) => node.id));
    if (ids.size !== graph.nodes.length)
      context.addIssue({ code: 'custom', message: 'Duplicate graph node IDs.' });
    if (new Set(graph.edges.map((edge) => edge.id)).size !== graph.edges.length)
      context.addIssue({ code: 'custom', message: 'Duplicate graph edge IDs.' });
    if (graph.edges.some((edge) => !ids.has(edge.fromMemberId) || !ids.has(edge.toMemberId)))
      context.addIssue({ code: 'custom', message: 'A graph endpoint is missing.' });
  });
export const genealogyDateSchema = z.object({
  calendar: calendarSchema,
  precision: precisionSchema,
  qualifier: qualifierSchema,
  year: z.number().int().nullish(),
  month: z.number().int().nullish(),
  day: z.number().int().nullish(),
  leapMonth: z.boolean().nullish(),
  rangeStart: optionalDate,
  rangeEnd: optionalDate,
  rawText: optionalText,
});
export const memberDetailSchema = z.object({
  id: idSchema,
  version: versionSchema,
  familyTreeId: idSchema,
  importedToTreeId: idSchema.nullish(),
  fullName: z.string(),
  avatarUrl: optionalText,
  gender: genderSchema,
  lifeStatus: lifeStatusSchema,
  visibility: z.enum(['MEMBERS_ONLY', 'RESTRICTED']),
  birthDate: genealogyDateSchema.nullish(),
  deathDate: genealogyDateSchema.nullish(),
  deathAnniversary: genealogyDateSchema.nullish(),
  dateOfBirth: optionalDate,
  dateOfDeath: optionalDate,
  biography: optionalText,
  hometown: optionalText,
  generationLevel: z.number().int().nullish(),
  archived: z.boolean(),
  unknownName: z.boolean(),
});
const pathSchema = z.object({
  commonAncestorId: idSchema.nullish(),
  fromMembers: z.array(idSchema),
  toMembers: z.array(idSchema),
  edgeIds: z.array(idSchema),
  temporalState: z.string(),
});
export const kinshipSchema = z.object({
  treeId: idSchema,
  graphVersion: versionSchema,
  fromMemberId: idSchema,
  toMemberId: idSchema,
  mode: z.string(),
  asOf: optionalDate,
  status: z.string(),
  message: optionalText,
  ruleSetVersion: optionalText,
  kinshipVocabulary: optionalText,
  kinshipJuniorAddress: optionalText,
  relations: z.array(
    z.object({
      type: z.string(),
      basis: optionalText,
      fromCallsTo: optionalText,
      toCallsFrom: optionalText,
      fromToDescription: optionalText,
      toFromDescription: optionalText,
      fromUp: z.number().int().nullish(),
      toUp: z.number().int().nullish(),
      commonAncestorIds: z.array(idSchema),
      paths: z.array(pathSchema),
      missingFacts: z.array(z.string()),
      explanationsTruncated: z.boolean(),
      temporalState: optionalText,
    }),
  ),
  pathNodes: z.array(graphNodeSchema),
  limitReached: z.boolean(),
});
export const clanKinshipSchema = kinshipSchema.omit({ treeId: true, graphVersion: true }).extend({
  clanId: idSchema,
  settingsTreeId: idSchema,
  pathEdges: z.array(graphEdgeSchema),
  memberTreeIds: z.record(z.string(), idSchema),
  pathTrees: z.record(z.string(), z.object({ name: z.string(), version: versionSchema })),
});
export const clanMemberSchema = z.object({
  member: graphNodeSchema,
  treeId: idSchema,
  treeName: z.string(),
});
export type ClanMember = z.infer<typeof clanMemberSchema>;
export type BackendClan = z.infer<typeof clanSchema>;
export type BackendTree = z.infer<typeof treeSchema>;
export type BackendGraph = z.infer<typeof graphSchema>;
export type BackendNode = z.infer<typeof graphNodeSchema>;
export type BackendEdge = z.infer<typeof graphEdgeSchema>;
export type GenealogyDate = z.infer<typeof genealogyDateSchema>;
export type GraphDirection = z.infer<typeof directionSchema>;
export type GraphOptions = { focusMemberId?: number; direction: GraphDirection; depth: number };
export type KinshipVocabulary = 'NORTHERN' | 'CENTRAL' | 'SOUTHERN';
export type KinshipOptions = {
  fromMemberId: number;
  toMemberId: number;
  asOf: string;
  kinshipVocabulary?: KinshipVocabulary;
};

export const lifeStatusLabels: Record<NonNullable<BackendNode['lifeStatus']>, string> = {
  ALIVE: 'Đang sống',
  DECEASED: 'Đã mất',
  MISSING: 'Mất tích',
  UNKNOWN: 'Chưa rõ tình trạng',
};
export const relationshipLabels: Record<BackendEdge['type'], string> = {
  PARENT_CHILD: 'Cha/mẹ → con',
  SPOUSE: 'Hôn phối',
  PARTNER: 'Bạn đời',
  GUARDIAN: 'Giám hộ',
  FOSTER_CARE: 'Chăm sóc nuôi dưỡng',
  SIBLING_ASSERTION: 'Ghi nhận anh/chị/em',
  ANCESTOR_ASSERTION: 'Ghi nhận tổ tiên',
  ADOPTIVE_PARENT: 'Cha/mẹ nuôi (cũ)',
  ADOPTIVE_CHILD: 'Con nuôi (cũ)',
  SIBLING: 'Anh/chị/em (cũ)',
  GRANDPARENT_GRANDCHILD: 'Ông/bà – cháu (cũ)',
  OTHER: 'Quan hệ khác',
};
const partnershipLabels: Record<NonNullable<BackendEdge['partnershipState']>, string> = {
  ACTIVE: 'Đang tiếp diễn',
  DIVORCED: 'Đã ly hôn',
  SEPARATED: 'Đã ly thân',
  WIDOWED: 'Góa',
  ANNULLED: 'Hủy hôn',
  ENDED: 'Đã kết thúc',
  UNKNOWN: 'Chưa rõ trạng thái',
};
export function describeRelationship(edge: BackendEdge) {
  const details: string[] = [relationshipLabels[edge.type]];
  if (edge.role && edge.role !== 'UNSPECIFIED') details.push(edge.role === 'FATHER' ? 'Cha' : 'Mẹ');
  if (edge.kind)
    details.push(
      { BIOLOGICAL: 'Huyết thống', ADOPTIVE: 'Nuôi dưỡng', LEGAL: 'Pháp lý' }[edge.kind],
    );
  if (edge.partnershipState) details.push(partnershipLabels[edge.partnershipState]);
  return details.join(' · ');
}
const qualifierLabels: Record<GenealogyDate['qualifier'], string> = {
  EXACT: '',
  APPROXIMATE: 'Khoảng ',
  BEFORE: 'Trước ',
  AFTER: 'Sau ',
  RANGE: '',
  UNKNOWN: 'Chưa xác định: ',
};
export function formatGenealogyDate(
  date: GenealogyDate | null | undefined,
  legacy?: string | null,
): string {
  if (!date) return legacy ? legacy.split('-').reverse().join('/') : 'Chưa rõ';
  const calendar =
    date.calendar === 'LUNAR'
      ? ' (âm lịch)'
      : date.calendar === 'UNSPECIFIED'
        ? ' (chưa rõ lịch)'
        : '';
  if (date.qualifier === 'RANGE')
    return `${date.rangeStart ?? 'Chưa rõ'} – ${date.rangeEnd ?? 'Chưa rõ'}${calendar}`;
  const components =
    date.precision === 'DAY'
      ? [date.day, date.month, date.year].filter((value) => value != null).join('/')
      : date.precision === 'MONTH'
        ? [date.month, date.year].filter((value) => value != null).join('/')
        : date.precision === 'YEAR' && date.year != null
          ? `Năm ${date.year}`
          : '';
  return components
    ? `${qualifierLabels[date.qualifier]}${components}${date.leapMonth ? ' (tháng nhuận)' : ''}${calendar}`
    : `${date.rawText?.trim() || 'Chưa rõ'}${calendar}`;
}
/** Bounds are not source dates: never turn January 1 into a certain birthday. */
export function graphBirthLabel(node: BackendNode): string {
  if (node.earliestBirth && node.earliestBirth === node.latestBirth)
    return node.earliestBirth.split('-').reverse().join('/');
  if (node.earliestBirth && node.latestBirth) return `${node.earliestBirth} – ${node.latestBirth}`;
  return node.birthYear != null
    ? `Ghi nhận năm ${node.birthYear} · chưa rõ độ chính xác`
    : 'Chưa rõ ngày sinh';
}

export const NODE_WIDTH = 208;
export const NODE_HEIGHT = 116;
const COLUMN_GAP = 42;
const ROW_GAP = 116;
export type PositionedNode = { node: BackendNode; x: number; y: number };
export type GraphLayout = {
  nodes: PositionedNode[];
  width: number;
  height: number;
  unsettled: boolean;
};
/** Visual layers only, not authoritative generation numbers or a relationship calculation. */
export function layoutBackendGraph(graph: BackendGraph): GraphLayout {
  const parents = new Map(graph.nodes.map((node) => [node.id, node.id]));
  const find = (id: number): number => {
    let result = id;
    while (parents.get(result) !== result) result = parents.get(result)!;
    return result;
  };
  for (const edge of graph.edges) {
    if (edge.type === 'SPOUSE' || edge.type === 'PARTNER')
      parents.set(find(edge.toMemberId), find(edge.fromMemberId));
  }
  const groups = new Map<number, BackendNode[]>();
  for (const node of graph.nodes) {
    const group = find(node.id);
    groups.set(group, [...(groups.get(group) ?? []), node]);
  }
  const outgoing = new Map<number, Set<number>>();
  const incoming = new Map([...groups.keys()].map((id) => [id, 0]));
  let unsettled = false;
  for (const edge of graph.edges.filter((edge) => edge.type === 'PARENT_CHILD')) {
    const from = find(edge.fromMemberId),
      to = find(edge.toMemberId);
    if (from === to) {
      unsettled = true;
      continue;
    }
    const children = outgoing.get(from) ?? new Set<number>();
    if (!children.has(to)) incoming.set(to, incoming.get(to)! + 1);
    children.add(to);
    outgoing.set(from, children);
  }
  const queue = [...incoming]
    .filter(([, count]) => count === 0)
    .map(([id]) => id)
    .sort((a, b) => a - b);
  const ranks = new Map<number, number>();
  for (const id of queue) ranks.set(id, 0);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const id = queue[cursor];
    for (const child of outgoing.get(id) ?? []) {
      ranks.set(child, Math.max(ranks.get(child) ?? 0, ranks.get(id)! + 1));
      incoming.set(child, incoming.get(child)! - 1);
      if (incoming.get(child) === 0) queue.push(child);
    }
  }
  const maxRank = Math.max(0, ...ranks.values());
  for (const id of groups.keys())
    if (!ranks.has(id) || incoming.get(id)! > 0) {
      ranks.set(id, maxRank + 1);
      unsettled = true;
    }
  const rows = new Map<number, BackendNode[]>();
  for (const [id, members] of groups)
    rows.set(ranks.get(id)!, [...(rows.get(ranks.get(id)!) ?? []), ...members]);
  const widest = Math.max(1, ...[...rows.values()].map((row) => row.length));
  const width = Math.max(820, widest * (NODE_WIDTH + COLUMN_GAP) + 64);
  const positioned: PositionedNode[] = [];
  for (const [rank, row] of rows) {
    const start = (width - row.length * (NODE_WIDTH + COLUMN_GAP) + COLUMN_GAP) / 2;
    row.forEach((node, index) =>
      positioned.push({
        node,
        x: start + index * (NODE_WIDTH + COLUMN_GAP),
        y: 64 + rank * (NODE_HEIGHT + ROW_GAP),
      }),
    );
  }
  return {
    nodes: positioned,
    width,
    height: Math.max(310, 128 + (Math.max(0, ...rows.keys()) + 1) * (NODE_HEIGHT + ROW_GAP)),
    unsettled,
  };
}
export function edgePath(
  edge: BackendEdge,
  from: PositionedNode,
  to: PositionedNode,
  lane: number,
): string {
  const fromX = from.x + NODE_WIDTH / 2,
    toX = to.x + NODE_WIDTH / 2;
  if (edge.type === 'PARENT_CHILD' && to.y > from.y) {
    const y1 = from.y + NODE_HEIGHT,
      y2 = to.y;
    const middle = y1 + 28 + (lane % 5) * 10;
    return `M ${fromX} ${y1} V ${Math.min(middle, y2 - 16)} H ${toX} V ${y2}`;
  }
  const top = Math.min(from.y, to.y) - 18 - (lane % 4) * 10;
  if (edge.type !== 'SPOUSE' && edge.type !== 'PARTNER') {
    const fromSide = from.x + NODE_WIDTH,
      toSide = to.x + NODE_WIDTH;
    const gutter = 16 + (lane % 3) * 4;
    return `M ${fromSide} ${from.y + NODE_HEIGHT / 2} H ${fromSide + gutter} V ${top} H ${toSide + gutter} V ${to.y + NODE_HEIGHT / 2} H ${toSide}`;
  }
  return `M ${fromX} ${from.y} V ${top} H ${toX} V ${to.y}`;
}
