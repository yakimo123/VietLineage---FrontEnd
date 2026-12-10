import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { locationSchema } from '@/features/backend-events/model';
import { genealogyDateSchema } from '@/features/backend-workspace/model';
import { resourceId, serverId } from './model';

const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const text = z.string().nullish();
const heritageProfile = z.object({
  clanId: serverId,
  version,
  configured: z.boolean(),
  originHistory: text,
  ancestralHomeland: text,
  founderMemberId: serverId.nullish(),
  founderName: text,
  founderNote: text,
  ancestralAnniversary: genealogyDateSchema.nullish(),
  sourceNote: text,
  ancestralTemples: z.array(locationSchema),
  ancestralTombs: z.array(locationSchema),
});

export type ClanHeritage = z.infer<typeof heritageProfile>;
export const heritageTextLimits = {
  originHistory: 20_000,
  ancestralHomeland: 500,
  founderNote: 2_000,
  sourceNote: 2_000,
} as const;
export const heritageLocationLimit = 50;

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const locationIds = z
  .array(serverId)
  .max(heritageLocationLimit)
  .refine((ids) => new Set(ids).size === ids.length)
  .optional();
const heritagePatch = z.strictObject({
  expectedVersion: version,
  originHistory: optionalText(heritageTextLimits.originHistory),
  ancestralHomeland: optionalText(heritageTextLimits.ancestralHomeland),
  founderMemberId: serverId.nullable().optional(),
  founderNote: optionalText(heritageTextLimits.founderNote),
  ancestralAnniversary: genealogyDateSchema.nullable().optional(),
  sourceNote: optionalText(heritageTextLimits.sourceNote),
  templeLocationIds: locationIds,
  tombLocationIds: locationIds,
});

export type ClanHeritagePatch = z.infer<typeof heritagePatch>;

const path = (clanId: number) => `/clans/${resourceId(clanId)}/heritage-profile`;
function scoped(profile: ClanHeritage, clanId: number) {
  if (
    profile.clanId !== clanId ||
    [...profile.ancestralTemples, ...profile.ancestralTombs].some(
      (location) => location.clanId !== clanId,
    )
  )
    throw new Error('Hồ sơ di sản nhận về không thuộc dòng họ đang chọn.');
  return profile;
}

export const clanHeritageRepository = {
  async get(clanId: number, signal?: AbortSignal) {
    return scoped(await apiDataRequest(path(clanId), heritageProfile, { signal }), clanId);
  },
  async update(clanId: number, patch: ClanHeritagePatch) {
    const body = JSON.stringify(heritagePatch.parse(patch));
    return scoped(
      await apiDataRequest(path(clanId), heritageProfile, { method: 'PATCH', body }),
      clanId,
    );
  },
};
