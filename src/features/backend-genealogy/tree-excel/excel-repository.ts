import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { serverId, serverVersion } from '@/features/backend-events/model';

const maxBytes = 2 * 1024 * 1024;
const fileSchema = z.object({
  filename: z.string().regex(/^vietlineage-(template|tree-\d+)\.xlsx$/),
  base64: z
    .string()
    .min(1)
    .max(Math.ceil(maxBytes / 3) * 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
const previewSchema = z.object({
  treeId: serverId,
  treeVersion: serverVersion,
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  members: z.number().int().min(1).max(500),
  relationships: z.number().int().min(0).max(2000),
  warnings: z.array(z.string()).max(2003),
});
const resultSchema = z.object({
  importId: serverId,
  treeId: serverId,
  treeVersion: serverVersion,
  members: z.number().int().min(1).max(500),
  relationships: z.number().int().min(0).max(2000),
});
export type ExcelPreview = z.infer<typeof previewSchema>;
const base = (treeId: number) => '/family-trees/' + serverId.parse(treeId) + '/excel';
function multipart(file: File) {
  if (!file.name.toLowerCase().endsWith('.xlsx') || file.size < 1 || file.size > maxBytes) {
    throw new Error('Chọn tệp .xlsx không quá 2 MiB.');
  }
  const body = new FormData();
  body.append('file', file);
  return body;
}
function scoped<T extends { treeId: number }>(data: T, treeId: number) {
  if (data.treeId !== treeId) throw new Error('Phản hồi không thuộc cây đang chọn.');
  return data;
}
export const excelRepository = {
  async download(treeId: number, kind: 'export' | 'template') {
    const epoch = tokenSessionEpoch();
    const file = await apiDataRequest(base(treeId) + '/' + kind, fileSchema);
    if (epoch !== tokenSessionEpoch()) throw new Error('Phiên đăng nhập đã thay đổi.');
    if (
      file.filename !==
      (kind === 'template' ? 'vietlineage-template.xlsx' : 'vietlineage-tree-' + treeId + '.xlsx')
    ) {
      throw new Error('Tên tệp phản hồi không đúng.');
    }
    const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
    if (bytes.length > maxBytes || bytes[0] !== 80 || bytes[1] !== 75)
      throw new Error('Tệp Excel không hợp lệ.');
    return {
      filename: file.filename,
      blob: new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    };
  },
  async preview(treeId: number, file: File) {
    return scoped(
      await apiDataRequest(base(treeId) + '/preview', previewSchema, {
        method: 'POST',
        body: multipart(file),
      }),
      treeId,
    );
  },
  async confirm(treeId: number, file: File, preview: ExcelPreview, key: string) {
    scoped(previewSchema.parse(preview), treeId);
    const body = multipart(file);
    body.append('expectedTreeVersion', String(preview.treeVersion));
    body.append('previewHash', preview.previewHash);
    body.append(
      'idempotencyKey',
      z
        .string()
        .regex(/^[A-Za-z0-9_-]{16,128}$/)
        .parse(key),
    );
    return scoped(
      await apiDataRequest(base(treeId) + '/confirm', resultSchema, { method: 'POST', body }),
      treeId,
    );
  },
};
