import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import {
  genealogyDateSchema,
  pageSchema,
  relationshipTypeSchema,
} from '@/features/backend-workspace/model';
import {
  positiveIdSchema as id,
  nonNegativeVersionSchema as version,
} from '@/features/backend-branches/model';

export const shareFields = [
  'fullName',
  'gender',
  'birthDate',
  'deathDate',
  'deathAnniversary',
  'lifeStatus',
  'unknownName',
  'biography',
  'hometown',
  'names',
] as const;
const field = z.enum(shareFields);
export type ShareField = z.infer<typeof field>;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const ids = z.array(id);
const disclosedProfile = z.object({
  fullName: z.string().nullish(),
  birthDate: genealogyDateSchema.nullish(),
});
const person = disclosedProfile.extend({
  id,
  gender: z.string().nullish(),
  deathDate: genealogyDateSchema.nullish(),
  unavailable: z.boolean().optional(),
});
const diagramEdge = z.object({
  id,
  fromMemberId: id,
  toMemberId: id,
  type: relationshipTypeSchema,
});
export type ImportDiagramEdge = z.infer<typeof diagramEdge>;
const pair = z.object({ sourceId: id, targetId: id });
const connection = z.discriminatedUnion('type', [
  pair.extend({ type: z.literal('UNRESOLVED'), note: z.string().trim().min(1).max(1000) }),
  pair.extend({ type: z.literal('SAME_PERSON'), evidenceIds: ids.min(1) }),
  pair.extend({
    type: z.literal('PARENT_CHILD'),
    evidenceIds: ids.min(1),
    kind: z.enum(['BIOLOGICAL', 'ADOPTIVE', 'LEGAL']),
    role: z.enum(['FATHER', 'MOTHER', 'UNSPECIFIED']),
  }),
]);
const branch = z.union([
  z.object({ rootSourceMemberId: id, existingBranchId: id }),
  z.object({
    rootSourceMemberId: id,
    name: z.string().trim().min(1).max(120),
    parentBranchId: id.nullable().optional(),
  }),
]);
const dependencyKeys = [
  'memberships',
  'accountLinks',
  'media',
  'events',
  'website',
  'finance',
  'subscriptions',
  'boundaryRelationships',
] as const;
export const keepSource = Object.fromEntries(dependencyKeys.map((key) => [key, 'KEEP_SOURCE']));
const fieldChoice = z.object({
  take: z.enum(['SOURCE', 'TARGET']),
  evidenceIds: ids.optional(),
  reason: z.string().max(1000).optional(),
});
const plan = z.object({
  members: z
    .array(
      z.object({
        sourceId: id,
        targetId: id.optional(),
        fields: z.partialRecord(field, fieldChoice).optional(),
        identityEvidenceIds: ids.optional(),
        identityReason: z.string().max(1000).optional(),
      }),
    )
    .min(1),
  distinctPairs: z.array(pair.extend({ reason: z.string().trim().min(1).max(1000) })),
  connection,
  branch,
  visibility: z.enum(['MEMBERS_ONLY', 'RESTRICTED']),
  dependencies: z.record(z.enum(dependencyKeys), z.literal('KEEP_SOURCE')),
});
export type ImportPlan = z.infer<typeof plan>;
export type ImportSide = 'SOURCE' | 'TARGET';
const matchDecision = z.object({ sourceId: id, targetId: id.nullish(), reviewed: z.boolean() });
const matchSuggestion = z.object({
  sourceId: id,
  targetId: id,
  reasons: z.array(z.string()),
  conflicts: z.array(z.string()),
  suggested: z.boolean(),
});
const review = z.object({
  decisions: z.array(matchDecision),
  suggestions: z.array(matchSuggestion),
});
export type MatchDecision = z.infer<typeof matchDecision>;
export type MatchReview = z.infer<typeof review>;
const readConnection = z.union([
  connection,
  z.object({
    type: z.literal('FOREST'),
    sourceId: id.nullish(),
    targetId: id.nullish(),
    note: z.string().nullish(),
  }),
]);
const disclosure = z.object({
  fields: z.array(field),
  evidenceIds: ids.nullish().transform((value) => value ?? []),
  excludedMemberIds: ids.nullish().transform((value) => value ?? []),
  memberIds: ids.nullish().transform((value) => value ?? []),
});
const emptyDocument = z.strictObject({}).transform(() => null);
const request = z.object({
  id,
  version,
  status: z.enum(['INVITED', 'REVIEW', 'COMPLETED', 'CANCELLED']),
  sourceClanId: id,
  targetClanId: id,
  sourceTreeId: id,
  targetTreeId: id.nullish(),
  authorityCurrent: z.boolean(),
  sourceConfirmed: z.boolean(),
  targetConfirmed: z.boolean(),
  previewHash: hash.nullish(),
  manifest: z
    .object({
      sourceDisclosure: disclosure,
      targetDisclosure: z.union([disclosure, emptyDocument]).nullish(),
      sourcePeople: z.array(person),
      sourceEdges: z.array(diagramEdge).optional(),
      targetEdges: z.array(diagramEdge).optional(),
      targetPeople: z.array(person),
      boundaryRelationships: version,
    })
    .nullish(),
  plan: z
    .union([
      z.object({
        connection: readConnection,
        branch,
        visibility: z.enum(['MEMBERS_ONLY', 'RESTRICTED']),
        review: review.nullish(),
      }),
      emptyDocument,
    ])
    .nullish(),
  result: z
    .object({ targetTreeId: id, branchId: id, newPeople: version, reusedPeople: version })
    .nullish(),
});
export type ImportRequest = z.infer<typeof request>;
const preview = z.object({
  importId: id,
  version,
  hash,
  executable: z.boolean(),
  blockers: z.array(z.string()),
  sourcePeople: version,
  newPeople: version,
  reusedPeople: version,
  relationships: version,
  branches: version,
  targetPeople: version,
  memberLimit: version,
  dependencies: z.object({ Event: version.optional() }).passthrough().optional(),
  projection: z
    .object({
      members: z
        .array(
          z.object({
            targetId: z.number().int(),
            sourceId: id.optional(),
            profile: disclosedProfile,
          }),
        )
        .optional(),
      relationships: z
        .array(
          z
            .object({
              from: z.number().int(),
              to: z.number().int(),
              type: z.string(),
            })
            .passthrough(),
        )
        .optional(),
    })
    .passthrough()
    .nullish(),
});
export type ImportPreview = z.infer<typeof preview>;
const fields = z.array(field).refine((value) => value.includes('fullName'));
const sourceDisclosure = z.object({ fields, evidenceIds: ids, excludedMemberIds: ids });
const targetDisclosure = z.object({ targetTreeId: id, fields, memberIds: ids, evidenceIds: ids });
export type SourceDisclosure = z.infer<typeof sourceDisclosure>;
export type TargetDisclosure = z.infer<typeof targetDisclosure>;
const base = '/genealogy-imports';
const resource = (value: number) => base + '/' + id.parse(value);
const write = (body: object, method = 'POST') => ({
  method,
  body: JSON.stringify(body),
  cache: 'no-store' as const,
});
function scoped(value: ImportRequest, expectedId: number, clanId: number) {
  if (value.id !== expectedId || ![value.sourceClanId, value.targetClanId].includes(clanId)) {
    throw new Error('Đề nghị trả về không thuộc dòng họ đang chọn.');
  }
  return value;
}
async function send(
  item: ImportRequest,
  clanId: number,
  path: string,
  extra = {},
  method = 'POST',
) {
  return scoped(
    await apiDataRequest(
      resource(item.id) + '/' + path,
      request,
      write({ ...extra, expectedVersion: item.version }, method),
    ),
    item.id,
    clanId,
  );
}
export const genealogyImports = {
  receiveLink(clanId: number) {
    return apiDataRequest(
      '/genealogy-imports/receive-links',
      z.object({ token: z.string(), expiresAt: z.string() }),
      { method: 'POST', body: JSON.stringify({ clanId: id.parse(clanId) }) },
    );
  },
  resolveRecipient(sourceClanId: number, token: string) {
    return apiDataRequest(
      '/genealogy-imports/receive-links/resolve',
      z.object({ clanId: id, name: z.string(), code: z.string().nullish(), expiresAt: z.string() }),
      {
        method: 'POST',
        body: JSON.stringify({
          sourceClanId: id.parse(sourceClanId),
          token: z.string().min(1).max(512).parse(token),
        }),
      },
    );
  },
  async list(clanId: number, page: number, signal?: AbortSignal) {
    const result = await apiDataRequest(
      base + '?clanId=' + id.parse(clanId) + '&page=' + version.parse(page) + '&size=20',
      pageSchema(request),
      { cache: 'no-store', signal },
    );
    for (const item of result.content) scoped(item, item.id, clanId);
    return result;
  },
  async detail(importId: number, clanId: number, signal?: AbortSignal) {
    return scoped(
      await apiDataRequest(resource(importId), request, { cache: 'no-store', signal }),
      importId,
      clanId,
    );
  },
  async status(importId: number, signal?: AbortSignal) {
    return apiDataRequest(
      resource(importId) + '/status',
      z.object({ id, version, status: request.shape.status }),
      { cache: 'no-store', signal },
    );
  },
  async create(
    clanId: number,
    draft: SourceDisclosure & {
      sourceTreeId: number;
      sourceBranchId?: number;
      targetClanId: number;
    },
  ) {
    const body = sourceDisclosure
      .extend({
        sourceTreeId: id,
        sourceBranchId: id.optional(),
        targetClanId: id.refine((value) => value !== clanId),
      })
      .parse(draft);
    const item = await apiDataRequest(base, request, write(body));
    if (
      item.sourceClanId !== clanId ||
      item.targetClanId !== body.targetClanId ||
      item.sourceTreeId !== body.sourceTreeId
    ) {
      throw new Error('Đề nghị vừa tạo không khớp dữ liệu đã chọn.');
    }
    return item;
  },
  accept: (item: ImportRequest, clanId: number) => send(item, clanId, 'accept'),
  discloseSource: (item: ImportRequest, clanId: number, draft: SourceDisclosure) =>
    send(item, clanId, 'disclosure', { ...sourceDisclosure.parse(draft), side: 'SOURCE' }, 'PUT'),
  discloseTarget: (item: ImportRequest, clanId: number, draft: TargetDisclosure) =>
    send(item, clanId, 'disclosure', { ...targetDisclosure.parse(draft), side: 'TARGET' }, 'PUT'),
  plan: (item: ImportRequest, clanId: number, draft: ImportPlan) =>
    send(item, clanId, 'plan', plan.parse(draft), 'PUT'),
  draft: (
    item: ImportRequest,
    clanId: number,
    draft: {
      decisions?: MatchDecision[];
      rootSourceMemberId?: number;
      branchName?: string;
      visibility?: 'MEMBERS_ONLY' | 'RESTRICTED';
    } = {},
  ) => send(item, clanId, 'draft', draft),
  candidates: (importId: number, signal?: AbortSignal) =>
    apiDataRequest(resource(importId) + '/candidates', z.array(pair), {
      cache: 'no-store',
      signal,
    }),
  async preview(item: ImportRequest) {
    const result = await apiDataRequest(
      resource(item.id) + '/preview',
      preview,
      write({ expectedVersion: item.version }),
    );
    if (result.importId !== item.id) throw new Error('Bản xem trước không thuộc đề nghị này.');
    return result;
  },
  confirm: (item: ImportRequest, clanId: number, side: ImportSide, previewHash: string) =>
    send(item, clanId, 'confirm', { side, previewHash: hash.parse(previewHash) }),
  execute: (item: ImportRequest, clanId: number, previewHash: string) =>
    send(item, clanId, 'execute', { previewHash: hash.parse(previewHash) }),
  cancel: (item: ImportRequest, clanId: number, reason: string) =>
    send(item, clanId, 'cancel', { reason: z.string().trim().min(1).max(1000).parse(reason) }),
};
