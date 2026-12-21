import { z } from 'zod';
import { serverId } from '@/features/backend-clan/model';
import { genealogyDateSchema, lifeStatusSchema } from '@/features/backend-workspace/model';
const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
/** BE 72f2062: a theme's look (colours are #RRGGBB). The page draws the layout it names. */
export const themeConfigurationSchema = z.object({
  layout: z.string(),
  font: z.string(),
  primaryColor: z.string(),
  backgroundColor: z.string(),
  textColor: z.string(),
  accentColor: z.string(),
  backgroundImageUrl: z.string().nullish(),
});
export const websiteThemeSchema = z.object({
  id: serverId,
  code: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/),
  name: z.string(),
  description: z.string(),
  previewImageUrl: z.string().nullish(),
  active: z.boolean(),
  version,
  configuration: themeConfigurationSchema,
});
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
  themeConfiguration: themeConfigurationSchema.nullish(),
});
export const siteContentSchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  theme: z.string(),
  themeConfiguration: themeConfigurationSchema.nullish(),
});
export type ThemeConfiguration = z.infer<typeof themeConfigurationSchema>;
export type WebsiteTheme = z.infer<typeof websiteThemeSchema>;
export const websiteSelectionSchema = z.object({
  configured: z.boolean(),
  version,
  treeIds: z.array(serverId),
  eventIds: z.array(serverId),
  albumIds: z.array(serverId),
  guestEventIds: z.array(serverId).default([]),
  guestAlbumIds: z.array(serverId).default([]),
  guestTreeIds: z.array(serverId).default([]),
});
export const guestEventSchema = z.object({
  id: serverId,
  name: z.string(),
  description: z.string().nullish(),
  type: z.string(),
  startTime: z.string().nullish(),
  endTime: z.string().nullish(),
  timeZone: z.string(),
});
export const guestAlbumSchema = z.object({
  id: serverId,
  name: z.string(),
  description: z.string().nullish(),
});
export const guestTreeSchema = z.object({ id: serverId, name: z.string() });
export const guestTreeMemberSchema = z.object({
  id: serverId,
  fullName: z.string(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNKNOWN']).nullish(),
  lifeStatus: lifeStatusSchema,
  birthDate: genealogyDateSchema.nullish(),
  deathDate: genealogyDateSchema.nullish(),
  deathAnniversary: genealogyDateSchema.nullish(),
  dateOfBirth: z.string().nullish(),
  dateOfDeath: z.string().nullish(),
  biography: z.string().nullish(),
  hometown: z.string().nullish(),
  avatarUrl: z.string().nullish(),
  generationLevel: z.number().int().nullish(),
  otherNames: z.array(z.string()),
  sharePath: z
    .string()
    .regex(/^\/shared\/profiles\/[A-Za-z0-9_-]{43}$/)
    .optional(),
});
export const guestAlbumDetailSchema = guestAlbumSchema.extend({
  images: z
    .object({
      content: z.array(
        z.object({ id: serverId, caption: z.string().nullish(), url: z.string().url().nullish() }),
      ),
      last: z.boolean(),
    })
    .passthrough(),
});
/**
 * The look this app draws for each theme the server stores. Every active theme has its own
 * distinct visual identity: DEFAULT is classic ivory-emerald editorial, while RONG_MAY keeps the
 * festive brocade + twin emerald dragons layout.
 */
const themeLooks: Record<string, string> = {
  DEFAULT: 'default',
  HERITAGE: 'heritage',
  GARDEN: 'garden',
  RONG_PHUONG: 'rong-phuong',
  RONG_MAY: 'rong-may',
  CO_TRANG: 'co-trang',
};
export const themeLook = (code: string | null | undefined) =>
  code ? (themeLooks[code] ?? null) : null;
/**
 * The theme a shared profile's link names (`?mau=rong-may`). The server answers a shared profile
 * without its clan on purpose. This is the look on the day the link was made; a link from a public
 * site also names that site (`?ho=`), whose current look then wins.
 */
export const sharedProfileTheme = (look: string | null) =>
  Object.keys(themeLooks).find((code) => themeLooks[code] === look) ?? null;
const themeLabels: Record<string, string> = {
  DEFAULT: 'Mặc định',
  HERITAGE: 'Truyền thống',
  GARDEN: 'Xanh thanh nhã',
  RONG_PHUONG: 'Rồng phượng',
  RONG_MAY: 'Rồng mây rực rỡ',
  CO_TRANG: 'Cổ trang sơn son',
};
export const themeLabel = (code: string | null | undefined) =>
  code ? (themeLabels[code] ?? code) : 'Mặc định';
/** Base `.api-clan-site` layout is RONG_MAY; every other theme applies its own `is-look-*` class. */
export const ownLayoutThemes = new Set(['RONG_MAY']);

/**
 * The configuration BE seeds for each catalogue theme: primary, background, text and accent
 * colours, with the theme's own layout and Be Vietnam Pro (V28__website_themes.sql; Cổ trang is
 * seeded only for in-memory H2, db/dev/website_themes.sql). These four colours only roughly
 * describe each look's painting, so a theme still on them is drawn exactly like its preview in
 * the theme picker.
 */
const catalogueColours: Record<string, readonly [string, string, string, string]> = {
  DEFAULT: ['#174538', '#FFF9EE', '#172D24', '#B58A42'],
  HERITAGE: ['#174538', '#FFF9EE', '#172D24', '#B58A42'],
  GARDEN: ['#456D52', '#F1F5E9', '#172D24', '#A98B4B'],
  RONG_PHUONG: ['#8C231F', '#FFF5DD', '#172D24', '#C5973D'],
  RONG_MAY: ['#B02C26', '#FFF8E8', '#172D24', '#D0A343'],
  CO_TRANG: ['#8C231F', '#FFF5DD', '#172D24', '#C5973D'],
};
/** The colours the platform's new-theme form starts with (`newTheme` in `WebsiteThemeAdmin`). */
const themeFormColours = ['#174538', '#FFF9EE', '#172D24', '#B58A42'] as const;
/**
 * True when a platform administrator has not changed the theme's colours: they are its seeded
 * ones, or still the new-theme form's starting ones. A theme added in that form without picking
 * colours (Cổ trang on the live server) keeps its look's painting, as its preview shows.
 */
function isCatalogueConfiguration(code: string, configuration: ThemeConfiguration) {
  const colours = catalogueColours[code];
  const saved = [
    configuration.primaryColor,
    configuration.backgroundColor,
    configuration.textColor,
    configuration.accentColor,
  ];
  const matches = (palette: readonly string[]) =>
    saved.every((value, index) => value.toUpperCase() === palette[index]);
  return (
    !!colours &&
    configuration.layout.trim() === code &&
    configuration.font === 'BE_VIETNAM_PRO' &&
    !configuration.backgroundImageUrl &&
    (matches(colours) || matches(themeFormColours))
  );
}

/**
 * Class, `data-theme`, and inline CSS custom properties for rendering a clan page (both member
 * `/website` and public/shared guest `/families/:slug`). The saved configuration controls the
 * layout; the theme code is its immutable catalogue identity. Saved colours, font and background
 * apply once a platform administrator changed them; a theme still on its seeded configuration
 * keeps its look's own painting, as the theme picker previews it.
 */
export function themePresentation(
  theme: string | null | undefined,
  configuration?: ThemeConfiguration | null,
) {
  const code = theme?.trim() || configuration?.layout?.trim() || 'DEFAULT';
  const layout = configuration?.layout?.trim() || code;
  const look = ownLayoutThemes.has(layout) ? null : (themeLook(layout) ?? themeLook(code));
  const className = `api-clan-site${look ? ` is-look-${look}` : ''}`;
  if (configuration && isCatalogueConfiguration(code, configuration))
    return { code, look, className, style: undefined };
  const style: Record<string, string> = {};
  const color = (value?: string) => !!value && /^#[0-9a-f]{6}$/i.test(value);
  if (color(configuration?.primaryColor)) {
    style['--theme-primary'] = configuration!.primaryColor;
    style['--cs-red'] = configuration!.primaryColor;
    style['--cs-son'] = configuration!.primaryColor;
  }
  if (color(configuration?.accentColor)) {
    style['--theme-accent'] = configuration!.accentColor;
    style['--cs-gold'] = configuration!.accentColor;
    style['--cs-line'] = configuration!.accentColor;
    style.borderColor = configuration!.accentColor;
  }
  if (color(configuration?.textColor)) {
    style['--theme-text'] = configuration!.textColor;
    style['--cs-text'] = configuration!.textColor;
    style.color = configuration!.textColor;
  }
  if (color(configuration?.backgroundColor)) {
    style['--theme-bg'] = configuration!.backgroundColor;
    style.backgroundColor = configuration!.backgroundColor;
    // A preset's opaque gradient would otherwise cover the configured background.
    style.backgroundImage = 'none';
  }
  if (configuration?.font === 'SERIF' || configuration?.font === 'BE_VIETNAM_PRO') {
    style.fontFamily =
      configuration.font === 'SERIF'
        ? "'Noto Serif', Georgia, serif"
        : "'Be Vietnam Pro', sans-serif";
    style['--theme-font'] = style.fontFamily;
  }
  const background = configuration?.backgroundImageUrl;
  if (background && /^https:\/\//.test(background) && !/[\s"\\]/.test(background)) {
    try {
      const url = new URL(background);
      if (!url.username && !url.password && !url.hash) {
        style.backgroundImage = `url(${JSON.stringify(url.href)})`;
        style.backgroundSize = 'cover';
        style.backgroundPosition = 'center';
      }
    } catch {
      /* A malformed optional image must not break the website. */
    }
  }
  return {
    code,
    look,
    // Marks a page whose painted background gave way to a saved one, for the looks that letter
    // on their own painting (Cổ trang's gold titles on lacquer).
    className:
      style.backgroundColor || style.backgroundImage
        ? `${className} has-saved-background`
        : className,
    style: Object.keys(style).length ? style : undefined,
  };
}
export const postSummarySchema = z.object({
  id: serverId,
  slug: z.string(),
  title: z.string(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'HIDDEN', 'DELETED']),
  version,
  publishedAt: z.string().nullish(),
});
export const postBlockTypeSchema = z.enum(['TEXT', 'IMAGE', 'VIDEO', 'FILE']);
export type PostBlockType = z.infer<typeof postBlockTypeSchema>;

export const websiteMediaTypeSchema = z.enum(['IMAGE', 'VIDEO', 'DOCUMENT']);

export const postBlockSchema = z.object({
  type: postBlockTypeSchema,
  text: z.string().nullish(),
  assetId: serverId.nullish(),
  caption: z.string().nullish(),
  mimeType: z.string().nullish(),
  fileSize: z.number().int().nonnegative().nullish(),
  fileName: z.string().nullish(),
});
export type PostBlock = z.infer<typeof postBlockSchema>;

export const WEBSITE_MEDIA_RULES = {
  IMAGE: {
    mimes: new Set(['image/jpeg', 'image/png', 'image/webp']),
    maxBytes: 10 * 1024 * 1024,
    label: 'Ảnh (JPEG, PNG, WebP · tối đa 10 MB)',
  },
  VIDEO: {
    mimes: new Set(['video/mp4', 'video/webm']),
    maxBytes: 100 * 1024 * 1024,
    label: 'Video (MP4, WebM · tối đa 100 MB)',
  },
  FILE: {
    mimes: new Set(['application/pdf']),
    maxBytes: 20 * 1024 * 1024,
    label: 'Tài liệu PDF (tối đa 20 MB)',
  },
} as const;

export const MAX_POST_BLOCKS = 30;
export const MAX_POST_MEDIA_BLOCKS = 15;
export const MAX_BLOCK_TEXT_LENGTH = 10000;
export const MAX_BLOCK_CAPTION_LENGTH = 255;

export const signedTransferSchema = z.object({
  url: z.string(),
  httpMethod: z.string(),
  expiresAt: z.string(),
  requiredHeaders: z.record(z.string(), z.string()),
});

export const websiteMediaUploadSchema = z.object({
  uploadId: serverId,
  fileName: z.string(),
  contentType: z.string(),
  fileSize: z.number().int().positive(),
  mediaType: websiteMediaTypeSchema,
  upload: signedTransferSchema,
});
export type WebsiteMediaUpload = z.infer<typeof websiteMediaUploadSchema>;

export const websiteMediaAssetSchema = z.object({
  assetId: serverId,
  mediaType: websiteMediaTypeSchema,
  mimeType: z.string(),
  fileSize: z.number().int().nonnegative(),
  fileName: z.string(),
});
export type WebsiteMediaAsset = z.infer<typeof websiteMediaAssetSchema>;

export const postSchema = postSummarySchema.extend({
  websiteId: serverId,
  authorId: serverId,
  content: z.string(),
  excerpt: z.string().nullish(),
  coverAssetId: serverId.nullish(),
  blocks: z.array(postBlockSchema).nullish(),
});
export const postContentSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  excerpt: z.string().nullish(),
  publishedAt: z.string().nullish(),
});
export const postContentSchema = postContentSummarySchema.extend({
  content: z.string(),
  coverAssetId: serverId.nullish(),
  blocks: z.array(postBlockSchema).nullish(),
});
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
/**
 * The server's answer on a new page address: the address it checked, whether it is free, and
 * free addresses (when it is free, the first one is the address itself).
 */
export const slugSuggestionSchema = z.object({
  baseSlug: z.string(),
  available: z.boolean(),
  suggestions: z.array(z.string()),
});
export type SlugSuggestion = z.infer<typeof slugSuggestionSchema>;
/** Up to three free addresses to offer instead of a taken one: each once, and valid here too. */
export const slugAlternatives = (answer: SlugSuggestion) =>
  [...new Set(answer.suggestions)]
    .filter((slug) => slug !== answer.baseSlug && slugSchema.safeParse(slug).success)
    .slice(0, 3);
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
export const postBlockInputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('TEXT'),
    text: z.string().trim().min(1).max(MAX_BLOCK_TEXT_LENGTH),
  }),
  z.object({
    type: z.enum(['IMAGE', 'VIDEO', 'FILE']),
    assetId: serverId,
    caption: z.string().trim().max(MAX_BLOCK_CAPTION_LENGTH).nullish(),
  }),
]);
export type PostBlockInput = z.infer<typeof postBlockInputSchema>;

export const postInputSchema = z
  .object({
    slug: postSlugSchema,
    title: z.string().trim().min(1).max(255),
    content: z.string().trim().max(50000).optional(),
    excerpt: z.string().trim().max(255),
    coverAssetId: serverId.nullish(),
    blocks: z.array(postBlockInputSchema).max(MAX_POST_BLOCKS).optional(),
  })
  .refine(
    (value) => Boolean(value.content?.trim()) || Boolean(value.blocks && value.blocks.length > 0),
    { message: 'Hãy viết nội dung hoặc chèn ít nhất một khối nội dung.' },
  );
export type BackendWebsite = z.infer<typeof websiteSchema>;
export type BackendPost = z.infer<typeof postSchema>;
export type WebsiteContent = z.infer<typeof siteContentSchema>;
export type WebsitePostContent = z.infer<typeof postContentSchema>;
export const audienceLabels = {
  PRIVATE: 'Nội bộ dòng họ',
  PUBLIC: 'Công khai với khách',
  PROTECTED: 'Bảo vệ bằng mã truy cập',
};
export type Audience = BackendWebsite['visibility'];
/** Who reads the page and its posts for each choice (members always can, once it is published). */
export const audienceReaders: Record<Audience, string> = {
  PRIVATE: 'mọi thành viên đang hoạt động của dòng họ',
  PROTECTED: 'thành viên dòng họ và người ngoài có mã truy cập do dòng họ cấp',
  PUBLIC: 'bất kỳ ai có địa chỉ trang, cùng các thành viên dòng họ',
};
/** Short form for the status card. */
export const audienceShort: Record<Audience, string> = {
  PRIVATE: 'Nội bộ dòng họ',
  PROTECTED: 'Người có mã truy cập',
  PUBLIC: 'Công khai',
};
/** A guest access code may be used up to this many times (server rule). */
export const MAX_CODE_USES = 1000;
/** How long a guest may read after entering a code (server rule, minutes). */
export const GRANT_MINUTES = 15;
/**
 * Pull the 43-character code out of whatever was pasted, often the whole invitation. A one-line
 * field drops the invitation's line breaks, so the code may run into the next word; the label in
 * front of it still marks where it starts.
 */
export function codeFrom(text: string) {
  const trimmed = text.trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(trimmed)) return trimmed;
  return (
    trimmed.match(/(?:^|[^A-Za-z0-9_-])([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/)?.[1] ??
    trimmed.match(/mã truy cập\s*:\s*([A-Za-z0-9_-]{43})/i)?.[1] ??
    trimmed
  );
}
export type AccessCode = z.infer<typeof codeSchema>;
/**
 * Where an access code stands, for the owner's list. `endedAt` is the issue time of the newest
 * code known to exist when the page was last taken down or changed readers: the server ends every
 * code issued up to then, although its list still records them as active.
 */
export function codeState(code: AccessCode, now = Date.now(), endedAt?: string | null) {
  if (!code.isActive) return 'revoked' as const;
  if (code.expiresAt && Date.parse(code.expiresAt) <= now) return 'expired' as const;
  if (code.maxUses != null && (code.usedCount ?? 0) >= code.maxUses) return 'used' as const;
  if (endedAt && code.issuedAt && Date.parse(code.issuedAt) <= Date.parse(endedAt))
    return 'ended' as const;
  return 'active' as const;
}
export const postStatusLabels = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đã xuất bản',
  HIDDEN: 'Đã ẩn',
  DELETED: 'Đã xóa',
};
