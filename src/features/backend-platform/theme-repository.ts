import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { pageSchema } from '@/features/backend-workspace/model';
import { websiteThemeSchema } from '@/features/backend-website/model';

export const themeLayouts = [
  'DEFAULT',
  'HERITAGE',
  'GARDEN',
  'RONG_PHUONG',
  'RONG_MAY',
  'CO_TRANG',
] as const;
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Màu cần có dạng #RRGGBB.');
export const themeImageUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    if (
      !/^https:\/\//.test(value) ||
      /\s/.test(value) ||
      [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
    )
      return false;
    try {
      const url = new URL(value);
      return !!url.hostname && !url.username && !url.password && !url.hash && !value.includes('#');
    } catch {
      return false;
    }
  }, 'Ảnh cần là địa chỉ HTTPS, không chứa khoảng trắng, tài khoản hoặc phần #.')
  .nullable();
const text = (max: number, message: string) => z.string().trim().min(1, message).max(max);
export const themeDraftSchema = z
  .object({
    code: z
      .string()
      .regex(
        /^[A-Z][A-Z0-9_]{0,63}$/,
        'Mã bắt đầu bằng chữ in hoa, chỉ gồm chữ in hoa, số và dấu gạch dưới (tối đa 64 ký tự).',
      ),
    name: text(120, 'Nhập tên theme.'),
    description: text(1000, 'Nhập mô tả theme.'),
    previewImageUrl: themeImageUrl,
    active: z.boolean(),
    configuration: z.object({
      layout: z.enum(themeLayouts),
      font: z.enum(['BE_VIETNAM_PRO', 'SERIF']),
      primaryColor: color,
      backgroundColor: color,
      textColor: color,
      accentColor: color,
      backgroundImageUrl: themeImageUrl,
    }),
  })
  .refine((value) => value.code !== 'DEFAULT' || value.active, 'Theme mặc định luôn phải bật.');
export type ThemeDraft = z.infer<typeof themeDraftSchema>;
const identifier = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const versionNumber = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const root = '/admin/website-themes';

export const themeRepository = {
  list(page: number, signal?: AbortSignal) {
    const index = z.number().int().min(0).max(4999).parse(page);
    return apiDataRequest(`${root}?page=${index}&size=20`, pageSchema(websiteThemeSchema), {
      signal,
    });
  },
  async detail(id: number, signal?: AbortSignal) {
    const result = await apiDataRequest(`${root}/${identifier.parse(id)}`, websiteThemeSchema, {
      signal,
    });
    if (result.id !== id) throw new Error('Phản hồi không đúng theme đã chọn.');
    return result;
  },
  create(draft: ThemeDraft) {
    return apiDataRequest(root, websiteThemeSchema, {
      method: 'POST',
      body: JSON.stringify(themeDraftSchema.parse(draft)),
    });
  },
  async update(id: number, version: number, draft: ThemeDraft) {
    const parsed = themeDraftSchema.parse(draft);
    // Theme identity is immutable; PATCH accepts only editable fields and the displayed version.
    const { name, description, previewImageUrl, active, configuration } = parsed;
    const result = await apiDataRequest(`${root}/${identifier.parse(id)}`, websiteThemeSchema, {
      method: 'PATCH',
      body: JSON.stringify({
        version: versionNumber.parse(version),
        name,
        description,
        previewImageUrl,
        active,
        configuration,
      }),
    });
    if (result.id !== id) throw new Error('Phản hồi không đúng theme đã chọn.');
    return result;
  },
};
