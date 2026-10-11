import { z } from 'zod';
import type { Member } from './types';

/** A draft can be incomplete; submission validation remains createMemberSchema's responsibility. */
export const memberDraftSchema = z.object({
  fullName: z.string().max(100),
  gender: z.enum(['male', 'female', 'other']),
  birthDate: z.string().max(10),
  deathDate: z.string().max(10),
  generation: z.string().max(3),
  hometown: z.string().max(150),
  occupation: z.string().max(100),
  biography: z.string().max(2000),
  fatherId: z.string(),
  motherId: z.string(),
  portraitDataUrl: z
    .union([
      z.literal(''),
      z
        .string()
        .max(1400000)
        .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
    ])
    .optional(),
  familyVisibility: z.enum(['family', 'private']).optional(),
  reason: z.string().max(1000).optional(),
  evidenceName: z.string().max(255).optional(),
});

export function createMemberSchema(members: Member[], editingId?: string) {
  return z
    .object({
      fullName: z
        .string()
        .trim()
        .min(2, 'Nhập họ tên từ 2 ký tự.')
        .max(100, 'Họ tên tối đa 100 ký tự.'),
      gender: z.enum(['male', 'female', 'other']),
      birthDate: z.iso
        .date('Nhập ngày sinh hợp lệ.')
        .refine(
          (date) => date <= new Date().toISOString().slice(0, 10),
          'Ngày sinh không thể ở tương lai.',
        ),
      deathDate: z.union([z.literal(''), z.iso.date('Nhập ngày mất hợp lệ.')]),
      generation: z
        .string()
        .refine((value) => /^([1-9]|1[0-9]|20)$/.test(value), 'Chọn đời thứ từ 1 đến 20.'),
      hometown: z.string().trim().max(150, 'Quê quán tối đa 150 ký tự.'),
      occupation: z.string().trim().max(100, 'Nghề nghiệp tối đa 100 ký tự.'),
      biography: z.string().trim().max(2000, 'Câu chuyện tối đa 2.000 ký tự.'),
      fatherId: z.string(),
      motherId: z.string(),
    })
    .superRefine((value, context) => {
      if (value.deathDate && value.deathDate < value.birthDate)
        context.addIssue({
          code: 'custom',
          path: ['deathDate'],
          message: 'Ngày mất phải từ ngày sinh trở đi.',
        });
      if (value.deathDate && value.deathDate > new Date().toISOString().slice(0, 10))
        context.addIssue({
          code: 'custom',
          path: ['deathDate'],
          message: 'Ngày mất không thể ở tương lai.',
        });
      if (value.fatherId && value.fatherId === value.motherId)
        context.addIssue({
          code: 'custom',
          path: ['motherId'],
          message: 'Cha và mẹ phải là hai người khác nhau.',
        });
      for (const field of ['fatherId', 'motherId'] as const) {
        if (!value[field]) continue;
        if (value[field] === editingId) {
          context.addIssue({
            code: 'custom',
            path: [field],
            message: 'Không thể chọn chính thành viên làm cha hoặc mẹ.',
          });
          continue;
        }
        const parent = members.find((member) => member.id === value[field]);
        if (!parent) {
          context.addIssue({
            code: 'custom',
            path: [field],
            message: 'Thành viên được chọn không còn trong dữ liệu.',
          });
          continue;
        }
        if (parent.birthDate >= value.birthDate)
          context.addIssue({
            code: 'custom',
            path: [field],
            message: 'Ngày sinh của cha/mẹ phải trước ngày sinh của con.',
          });
        if (parent.generation + 1 !== Number(value.generation))
          context.addIssue({
            code: 'custom',
            path: ['generation'],
            message: `Đời thứ phải là ${parent.generation + 1} theo cha/mẹ đã chọn.`,
          });
      }
      if (editingId) {
        const descendants = new Set<string>([editingId]);
        let expanded = true;
        while (expanded) {
          expanded = false;
          members.forEach((member) => {
            if (
              !descendants.has(member.id) &&
              ((member.fatherId && descendants.has(member.fatherId)) ||
                (member.motherId && descendants.has(member.motherId)))
            ) {
              descendants.add(member.id);
              expanded = true;
            }
          });
        }
        for (const field of ['fatherId', 'motherId'] as const)
          if (descendants.has(value[field]))
            context.addIssue({
              code: 'custom',
              path: [field],
              message: 'Không thể chọn hậu duệ làm cha hoặc mẹ (quan hệ vòng lặp).',
            });
        members
          .filter((member) => member.fatherId === editingId || member.motherId === editingId)
          .forEach((child) => {
            if (child.generation !== Number(value.generation) + 1)
              context.addIssue({
                code: 'custom',
                path: ['generation'],
                message: `Đời thứ phải tương thích với con ${child.fullName} (đời ${child.generation}).`,
              });
            if (value.birthDate >= child.birthDate)
              context.addIssue({
                code: 'custom',
                path: ['birthDate'],
                message: `Ngày sinh phải trước ngày sinh của con ${child.fullName}.`,
              });
          });
      }
    });
}

export type MemberFormValues = z.infer<ReturnType<typeof createMemberSchema>>;
