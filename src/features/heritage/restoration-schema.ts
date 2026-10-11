import { z } from 'zod';

export const restorationSettingsSchema = z
  .object({
    denoise: z.boolean(),
    sharpen: z.boolean(),
    repair: z.boolean(),
    colorize: z.boolean(),
    visibility: z.enum(['private', 'family', 'public']),
    shareConsent: z.boolean(),
  })
  .superRefine((value, context) => {
    if (!value.denoise && !value.sharpen && !value.repair && !value.colorize)
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Chọn ít nhất một tùy chọn phục hồi.',
      });
    if (value.visibility !== 'private' && !value.shareConsent)
      context.addIssue({
        code: 'custom',
        path: ['shareConsent'],
        message: 'Cần đồng ý riêng trước khi chia sẻ ảnh với người khác.',
      });
  });
export type RestorationSettings = z.infer<typeof restorationSettingsSchema>;
export const defaultRestorationSettings: RestorationSettings = {
  denoise: true,
  sharpen: true,
  repair: true,
  colorize: false,
  visibility: 'private',
  shareConsent: false,
};
export function restorationFileError(file: Pick<File, 'type' | 'size'>): string | null {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    return 'Chọn ảnh JPG, PNG hoặc WebP.';
  if (file.size < 1 || file.size > 20 * 1024 * 1024)
    return 'Ảnh phải có dung lượng từ 1 byte đến 20 MB.';
  return null;
}
