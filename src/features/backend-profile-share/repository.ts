import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { genealogyDateSchema } from '@/features/backend-workspace/model';
import { serverId, serverVersion } from '@/features/backend-genealogy/model';

export const fieldNames = [
  'fullName',
  'avatarUrl',
  'gender',
  'birthDate',
  'deathDate',
  'hometown',
  'biography',
] as const;
export type ShareField = (typeof fieldNames)[number];
export const fieldLabels: Record<ShareField, string> = {
  fullName: 'Họ và tên',
  avatarUrl: 'Ảnh đại diện',
  gender: 'Giới tính',
  birthDate: 'Ngày sinh',
  deathDate: 'Ngày mất',
  hometown: 'Quê quán',
  biography: 'Tiểu sử',
};
const field = z.enum(fieldNames);
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const shareStateSchema = z.object({
  version: serverVersion.nullable(),
  active: z.boolean(),
  fields: z.array(field),
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
  sharePath: z
    .string()
    .regex(/^\/shared\/profiles\/[A-Za-z0-9_-]{43}$/)
    .nullable(),
});
export type ShareState = z.infer<typeof shareStateSchema>;
export const publicProfileSchema = z
  .object({
    kind: z.enum(['USER', 'MEMBER']),
    fields: z
      .object({
        fullName: z.string().optional(),
        avatarUrl: z.string().optional(),
        gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNKNOWN']).optional(),
        birthDate: genealogyDateSchema.omit({ rawText: true }).optional(),
        deathDate: genealogyDateSchema.omit({ rawText: true }).optional(),
        hometown: z.string().optional(),
        biography: z.string().optional(),
      })
      .strict(),
  })
  .strict();
export type PublicProfile = z.infer<typeof publicProfileSchema>;
export type ShareSubject =
  { kind: 'USER' } | { kind: 'MEMBER'; treeId: number; memberId: number; version: number };
export function shareEndpoint(subject: ShareSubject) {
  return subject.kind === 'USER'
    ? '/users/me/profile-share'
    : `/family-trees/${serverId.parse(subject.treeId)}/members/${serverId.parse(subject.memberId)}/profile-share`;
}
const inputSchema = z
  .object({
    fields: z
      .array(field)
      .min(1)
      .max(7)
      .refine((value) => new Set(value).size === value.length),
    expiresAt: z.iso.datetime({ offset: true }).nullable(),
    expectedVersion: serverVersion.nullable(),
    consentConfirmed: z.boolean(),
  })
  .strict();
export const profileShareRepository = {
  settings(subject: ShareSubject, signal?: AbortSignal) {
    return apiDataRequest(shareEndpoint(subject), shareStateSchema, { signal, cache: 'no-store' });
  },
  create(subject: ShareSubject, input: z.infer<typeof inputSchema>) {
    const body = inputSchema.parse(input);
    if (
      subject.kind === 'USER' &&
      body.fields.some((key) => !['fullName', 'avatarUrl'].includes(key))
    )
      throw new Error('Thẻ tài khoản chỉ chia sẻ tên và ảnh đại diện.');
    return apiDataRequest(shareEndpoint(subject), shareStateSchema, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        ...(subject.kind === 'MEMBER'
          ? { expectedMemberVersion: serverVersion.parse(subject.version) }
          : {}),
      }),
    });
  },
  revoke(subject: ShareSubject, version: number | null) {
    return apiDataRequest(`${shareEndpoint(subject)}/revoke`, shareStateSchema, {
      method: 'POST',
      body: JSON.stringify({ expectedVersion: serverVersion.nullable().parse(version) }),
    });
  },
  publicProfile(token: string, signal?: AbortSignal) {
    return apiDataRequest(`/public/profiles/${tokenSchema.parse(token)}`, publicProfileSchema, {
      auth: 'none',
      signal,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  },
};

export function shareUrl(path: string, origin = window.location.origin) {
  if (!/^\/shared\/profiles\/[A-Za-z0-9_-]{43}$/.test(path))
    throw new Error('Liên kết chia sẻ không hợp lệ.');
  const base = new URL(import.meta.env.VITE_APP_PUBLIC_URL || origin);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password)
    throw new Error('Địa chỉ website chưa được cấu hình đúng.');
  return new URL(path, base.origin).href;
}
