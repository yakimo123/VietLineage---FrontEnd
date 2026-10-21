import { z } from 'zod';
import { serverId } from '@/features/backend-clan/model';
const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const websiteSchema = z.object({
  id: serverId,
  clanId: serverId,
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  theme: z.string(),
  visibility: z.enum(['PRIVATE', 'PUBLIC', 'PROTECTED']),
  isPublished: z.boolean(),
  version,
});
export const siteContentSchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  theme: z.string(),
});
export const postSummarySchema = z.object({
  id: serverId,
  slug: z.string(),
  title: z.string(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'HIDDEN', 'DELETED']),
  version,
  publishedAt: z.string().nullish(),
});
export const postSchema = postSummarySchema.extend({
  websiteId: serverId,
  authorId: serverId,
  content: z.string(),
  excerpt: z.string().nullish(),
});
export const postContentSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  excerpt: z.string().nullish(),
  publishedAt: z.string().nullish(),
});
export const postContentSchema = postContentSummarySchema.extend({ content: z.string() });
export const codeSchema = z.object({
  id: serverId,
  version,
  trustedIssuance: z.boolean(),
  isActive: z.boolean(),
  maxUses: z.number().int().nullish(),
  usedCount: z.number().int().nullish(),
  issuedAt: z.string().nullish(),
  expiresAt: z.string().nullish(),
});
export const codeCreatedSchema = z.object({ metadata: codeSchema, code: z.string() });
export const grantSchema = z.object({
  accessToken: z.string().min(1),
  expiresAt: z.iso.datetime(),
});
export const accessSecretSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{43}$/, 'Mã truy cập cần đúng 43 ký tự do dòng họ cấp.');
const reserved = new Set(['admin', 'api', 'access', 'content', 'me', 'posts']);
export const slugSchema = z
  .string()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .refine((value) => !reserved.has(value));
export const postSlugSchema = z
  .string()
  .min(3)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .refine((value) => !reserved.has(value));
export const websiteInputSchema = z.object({
  slug: slugSchema,
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().min(1).max(5000),
});
export const postInputSchema = z.object({
  slug: postSlugSchema,
  title: z.string().trim().min(1).max(255),
  content: z.string().trim().min(1).max(50000),
  excerpt: z.string().trim().max(255),
});
export type BackendWebsite = z.infer<typeof websiteSchema>;
export type BackendPost = z.infer<typeof postSchema>;
export type WebsiteContent = z.infer<typeof siteContentSchema>;
export type WebsitePostContent = z.infer<typeof postContentSchema>;
export const audienceLabels = {
  PRIVATE: 'Nội bộ dòng họ',
  PUBLIC: 'Công khai với khách',
  PROTECTED: 'Bảo vệ bằng mã truy cập',
};
export const postStatusLabels = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đã xuất bản',
  HIDDEN: 'Đã ẩn',
  DELETED: 'Đã xóa',
};
