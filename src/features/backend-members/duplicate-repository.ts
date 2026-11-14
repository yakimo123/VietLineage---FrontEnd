import { z } from 'zod';
import { apiDataRequest } from '@/shared/api/client';

const resultSchema = z.object({
  treeId: z.number(),
  total: z.number(),
  candidates: z.array(
    z.object({
      memberId: z.number(),
      fullName: z.string(),
      birthYear: z.number().nullable(),
      exactName: z.boolean(),
      sharedParent: z.boolean(),
      sameBirthYear: z.boolean(),
      parents: z.array(z.object({ id: z.number(), fullName: z.string() })),
    }),
  ),
});

export async function checkDuplicateName(treeId: number, body: string, signal?: AbortSignal) {
  const result = await apiDataRequest(
    `/family-trees/${treeId}/members/duplicate-check`,
    resultSchema,
    { method: 'POST', body, signal },
  );
  if (result.treeId !== treeId) throw new Error('Phản hồi không thuộc cây gia phả đang chọn.');
  return result;
}
