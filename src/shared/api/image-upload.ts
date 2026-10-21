import { z } from 'zod';
import { apiDataRequest } from './client';
import { uploadSignedFile } from './signed-transfer';

export type ImageTarget = 'USER_AVATAR' | 'CLAN_AVATAR' | 'FAMILY_MEMBER_AVATAR' | 'MEDIA_ASSET';

const ticketSchema = z.object({
  uploadUrl: z.string().url(),
  publicUrl: z.string().url(),
  httpMethod: z.literal('PUT'),
  expiresAt: z.string(),
  requiredHeaders: z.record(z.string(), z.string()).nullish(),
});
const imageTypes: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
export const imageLimit = (target: ImageTarget) =>
  (target === 'MEDIA_ASSET' ? 20 : 5) * 1024 * 1024;

export function checkImage(file: File, target: ImageTarget) {
  if (!imageTypes[file.type]) return 'Chọn ảnh JPG, PNG hoặc WebP.';
  if (file.size < 1 || file.size > imageLimit(target))
    return `Ảnh cần nhỏ hơn ${imageLimit(target) / 1024 / 1024} MB.`;
  return null;
}

/**
 * Sends one image straight to the storage the server signs for, then returns its public
 * address to save on the profile. The signed address never carries the account's login.
 */
export async function uploadImage(file: File, target: ImageTarget, signal?: AbortSignal) {
  const problem = checkImage(file, target);
  if (problem) throw new Error(problem);
  const ticket = await apiDataRequest('/storage/presigned-upload-url', ticketSchema, {
    method: 'POST',
    // The original file name may hold personal details; the server only needs a label.
    body: JSON.stringify({
      targetType: target,
      fileName: `anh.${imageTypes[file.type]}`,
      contentType: file.type,
      fileSize: file.size,
    }),
    signal,
  });
  await uploadSignedFile(
    {
      url: ticket.uploadUrl,
      httpMethod: ticket.httpMethod,
      expiresAt: ticket.expiresAt,
      requiredHeaders: ticket.requiredHeaders,
    },
    file,
    signal,
  );
  return ticket.publicUrl;
}
