import { z } from 'zod';
import { eventCategories } from './types';

export const eventFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Tên sự kiện cần ít nhất 3 ký tự.')
      .max(120, 'Tên sự kiện tối đa 120 ký tự.'),
    category: z.enum(eventCategories),
    date: z.iso.date('Chọn ngày bắt đầu hợp lệ.'),
    endDate: z.iso.date('Chọn ngày kết thúc hợp lệ.'),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Chọn giờ bắt đầu hợp lệ.'),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Chọn giờ kết thúc hợp lệ.'),
    allDay: z.boolean(),
    location: z.string().trim().min(2, 'Nhập địa điểm tổ chức.').max(200),
    address: z.string().trim().max(300),
    organizer: z.string().trim().min(2, 'Nhập đơn vị tổ chức.').max(150),
    description: z.string().trim().max(5000),
    visibility: z.enum(['members', 'public', 'private']),
    invitedMemberIds: z.array(z.string()).max(500),
    agenda: z
      .array(
        z.object({
          time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ chương trình chưa hợp lệ.'),
          title: z.string().trim().min(1, 'Nhập tên hoạt động.').max(150),
          description: z.string().trim().max(300),
        }),
      )
      .max(30),
    materials: z
      .array(
        z.object({
          id: z.string(),
          name: z.string().max(255),
          type: z.string(),
          size: z
            .number()
            .int()
            .min(1)
            .max(20 * 1024 * 1024),
        }),
      )
      .max(5),
  })
  .superRefine((value, context) => {
    if (
      value.endDate < value.date ||
      (!value.allDay && value.date === value.endDate && value.endTime <= value.startTime)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
      });
    }
    if (!value.allDay && value.date === value.endDate)
      value.agenda.forEach((item, index) => {
        if (item.time < value.startTime || item.time >= value.endTime)
          context.addIssue({
            code: 'custom',
            path: ['agenda', index, 'time'],
            message: 'Giờ hoạt động phải nằm trong thời gian sự kiện.',
          });
      });
    const times = value.agenda.map((item) => item.time);
    if (value.visibility === 'private' && value.invitedMemberIds.length === 0)
      context.addIssue({
        code: 'custom',
        path: ['invitedMemberIds'],
        message: 'Chọn ít nhất một thành viên cho sự kiện chỉ dành cho người được mời.',
      });
    if (new Set(times).size !== times.length)
      context.addIssue({
        code: 'custom',
        path: ['agenda'],
        message: 'Các hoạt động không được trùng giờ bắt đầu.',
      });
  });

export type EventFormValues = z.infer<typeof eventFormSchema>;
export const storedEventSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.enum(eventCategories),
  date: z.iso.date(),
  endDate: z.iso.date().optional(),
  startTime: z.string(),
  endTime: z.string(),
  allDay: z.boolean().optional(),
  location: z.string(),
  address: z.string(),
  description: z.string(),
  attendeeCount: z.number().int().nonnegative(),
  image: z.string().optional(),
  photos: z
    .array(
      z.object({
        src: z.string().trim().min(1),
        title: z.string().trim().min(1).max(255),
        caption: z.string().trim().max(500).optional(),
      }),
    )
    .optional(),
  agenda: z.array(z.object({ time: z.string(), title: z.string(), description: z.string() })),
  organizer: z.string().optional(),
  visibility: z.enum(['members', 'public', 'private']).optional(),
  publication: z.enum(['draft', 'published']).optional(),
  invitedMemberIds: z.array(z.string()).optional(),
  materials: z
    .array(z.object({ id: z.string(), name: z.string(), type: z.string(), size: z.number() }))
    .optional(),
  updatedAt: z.iso.datetime().optional(),
});
