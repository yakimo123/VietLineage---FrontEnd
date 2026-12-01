import { z } from 'zod';
import type { WebsiteTheme } from '@/features/backend-website/model';

export const themeLayouts = [
  'DEFAULT',
  'HERITAGE',
  'GARDEN',
  'RONG_PHUONG',
  'RONG_MAY',
  'CO_TRANG',
] as const;
export const themeFonts = ['BE_VIETNAM_PRO', 'SERIF'] as const;
export const themeColors = {
  primaryColor: 'Màu chủ đạo',
  backgroundColor: 'Màu nền',
  textColor: 'Màu chữ',
  accentColor: 'Màu nhấn',
} as const;

const imageUrl = z
  .string()
  .max(2048, 'Đường dẫn ảnh tối đa 2048 ký tự.')
  .refine((value) => {
    if (!value.startsWith('https://') || /[\s\\#]/.test(value)) return false;
    const url = URL.parse(value);
    return Boolean(url?.hostname && !url.username && !url.password && !url.hash);
  }, 'Dùng đường dẫn ảnh HTTPS, không kèm thông tin đăng nhập hoặc phần sau dấu #.')
  .nullable();
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Màu phải theo dạng #RRGGBB.');
const configuration = z.object({
  layout: z.enum(themeLayouts),
  font: z.enum(themeFonts),
  primaryColor: color,
  backgroundColor: color,
  textColor: color,
  accentColor: color,
  backgroundImageUrl: imageUrl,
});
const terms = z.object({
  name: z.string().trim().min(1, 'Nhập tên giao diện.').max(120, 'Tên tối đa 120 ký tự.'),
  description: z.string().trim().min(1, 'Nhập mô tả.').max(1000, 'Mô tả tối đa 1000 ký tự.'),
  previewImageUrl: imageUrl,
  active: z.boolean(),
  configuration,
});
export const themeCreateInput = terms.extend({
  code: z
    .string()
    .trim()
    .regex(
      /^[A-Z][A-Z0-9_]{0,63}$/,
      'Mã bắt đầu bằng chữ in hoa, dùng tối đa 64 chữ in hoa, số hoặc dấu gạch dưới.',
    ),
});
type ThemeTerms = z.input<typeof terms>;
export type ThemeCreate = z.input<typeof themeCreateInput>;
export const themeUpdateInput = terms
  .partial()
  .extend({
    version: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  })
  .refine(
    (data) => Object.entries(data).some(([key, value]) => key !== 'version' && value !== undefined),
    'Chưa có thay đổi để lưu.',
  );
export type ThemeUpdate = z.input<typeof themeUpdateInput>;

export function themeChanges(theme: WebsiteTheme, values: ThemeTerms): ThemeUpdate | null {
  const next = terms.parse(values);
  const current = theme.configuration;
  const configChanged =
    next.configuration.layout !== current.layout ||
    next.configuration.font !== current.font ||
    (Object.keys(themeColors) as (keyof typeof themeColors)[]).some(
      (key) => next.configuration[key] !== current[key],
    ) ||
    next.configuration.backgroundImageUrl !== (current.backgroundImageUrl ?? null);
  const changes = {
    ...(next.name !== theme.name ? { name: next.name } : {}),
    ...(next.description !== theme.description ? { description: next.description } : {}),
    ...(next.previewImageUrl !== (theme.previewImageUrl ?? null)
      ? { previewImageUrl: next.previewImageUrl }
      : {}),
    ...(next.active !== theme.active ? { active: next.active } : {}),
    ...(configChanged ? { configuration: next.configuration } : {}),
  };
  return Object.keys(changes).length ? { version: theme.version, ...changes } : null;
}
