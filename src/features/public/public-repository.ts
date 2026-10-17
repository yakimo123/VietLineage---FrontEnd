import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { localCalendarDate } from '@/shared/lib/calendar-date';
import { isMockMode } from '@/shared/config/env';
import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import { useSession } from '@/features/auth/session';
import { canManageMemberQr } from '@/features/members/access';
import { saveOnboardingRequest } from '@/features/auth/onboarding';
import { requireJoinAccount } from '@/features/auth/join-transaction';
import { readPublicPage } from '@/features/administration/repository';

export const familySlug = 'nguyen-dinh';
function requirePublicAdapter() {
  if (!isMockMode)
    throw new Error(
      'Chưa có hợp đồng API hồ sơ công khai và yêu cầu tham gia. Chế độ API không tự hiển thị hoặc lưu dữ liệu mẫu.',
    );
}
export interface PublicMember {
  publicId: string;
  name: string;
  familyName: string;
  generation: number;
  lifeYears?: string;
  deceased: boolean;
  story: string;
  relatives: { publicId: string; name: string; relation: string }[];
}

/** Explicit, approved fictional public projection; never spread a private Member record here. */
export const publicMemberFixtures: readonly PublicMember[] = [
  {
    publicId: 'vl-minh',
    name: 'Nguyễn Đình Minh',
    familyName: 'Dòng họ Nguyễn Đình',
    generation: 1,
    lifeYears: '1937 – 2021',
    deceased: true,
    story:
      'Người thầy yêu những câu chuyện quê nhà, đặt nền móng cho việc ghi chép ký ức gia đình. Trích lục công khai hư cấu dùng trong môi trường phát triển.',
    relatives: [
      { publicId: 'vl-lan', name: 'Trần Thị Lan', relation: 'Hôn phối' },
      { publicId: 'vl-hung', name: 'Nguyễn Đình Hùng', relation: 'Con' },
      { publicId: 'vl-ha', name: 'Nguyễn Đình Hà', relation: 'Con' },
    ],
  },
  {
    publicId: 'vl-lan',
    name: 'Trần Thị Lan',
    familyName: 'Dòng họ Nguyễn Đình',
    generation: 1,
    deceased: false,
    story:
      'Thành viên của gia đình mẫu đã cho phép hiển thị tên và vị trí phả hệ trong bản dữ liệu hư cấu.',
    relatives: [{ publicId: 'vl-minh', name: 'Nguyễn Đình Minh', relation: 'Hôn phối' }],
  },
  {
    publicId: 'vl-hung',
    name: 'Nguyễn Đình Hùng',
    familyName: 'Dòng họ Nguyễn Đình',
    generation: 2,
    deceased: false,
    story: 'Thông tin giới thiệu được chọn riêng cho hồ sơ công khai của gia đình mẫu.',
    relatives: [
      { publicId: 'vl-minh', name: 'Nguyễn Đình Minh', relation: 'Cha' },
      { publicId: 'vl-lan', name: 'Trần Thị Lan', relation: 'Mẹ' },
      { publicId: 'vl-an', name: 'Nguyễn Đình An', relation: 'Con' },
    ],
  },
  {
    publicId: 'vl-ha',
    name: 'Nguyễn Đình Hà',
    familyName: 'Dòng họ Nguyễn Đình',
    generation: 2,
    deceased: false,
    story: 'Thông tin giới thiệu được chọn riêng cho hồ sơ công khai của gia đình mẫu.',
    relatives: [{ publicId: 'vl-minh', name: 'Nguyễn Đình Minh', relation: 'Cha' }],
  },
  {
    publicId: 'vl-an',
    name: 'Nguyễn Đình An',
    familyName: 'Dòng họ Nguyễn Đình',
    generation: 3,
    deceased: false,
    story:
      'Yêu công nghệ và những chuyến về quê; cùng gia đình tiếp nối việc gìn giữ ký ức. Đây là nội dung giới thiệu công khai hư cấu, không phải toàn bộ hồ sơ cá nhân.',
    relatives: [{ publicId: 'vl-hung', name: 'Nguyễn Đình Hùng', relation: 'Cha' }],
  },
];

const qrStateSchema = z.record(
  z.string(),
  z.object({ active: z.boolean(), version: z.number().int().min(1), updatedAt: z.string() }),
);
type QrState = z.infer<typeof qrStateSchema>;
function readQrStates() {
  return readDemo<QrState>(
    'public-qr-state',
    {},
    (value): value is QrState => qrStateSchema.safeParse(value).success,
  );
}
export function getQrState(publicId: string) {
  return readQrStates()[publicId] ?? { active: true, version: 1, updatedAt: '2026-10-10' };
}
export function publicProfileUrl(publicId: string, origin = window.location.origin) {
  const url = new URL(`/public/members/${encodeURIComponent(publicId)}`, origin);
  url.searchParams.set('v', String(getQrState(publicId).version));
  return url.href;
}
export const publicMemberRepository = {
  async get(publicId: string, version?: number): Promise<PublicMember | null> {
    requirePublicAdapter();
    const state = getQrState(publicId);
    if (!state.active || (version !== undefined && version !== state.version)) return null;
    const profile = publicMemberFixtures.find((member) => member.publicId === publicId);
    return profile ? structuredClone(profile) : null;
  },
  async setQrState({
    publicId,
    action,
  }: {
    publicId: string;
    action: 'disable' | 'enable' | 'regenerate';
  }) {
    requirePublicAdapter();
    if (!publicMemberFixtures.some((member) => member.publicId === publicId))
      throw new Error('Hồ sơ này chưa có bản công khai được chọn.');
    const previous = getQrState(publicId);
    const next = {
      active: action !== 'disable',
      version: action === 'regenerate' ? previous.version + 1 : previous.version,
      updatedAt: new Date().toISOString(),
    };
    if (!writeDemo('public-qr-state', { ...readQrStates(), [publicId]: next }))
      throw new Error('Không lưu được trạng thái QR trên trình duyệt.');
    return next;
  },
};
export function usePublicMember(publicId: string, version?: number) {
  return useQuery({
    queryKey: ['public-members', publicId, version],
    queryFn: () => publicMemberRepository.get(publicId, version),
  });
}
export function useManageQr() {
  const client = useQueryClient();
  const { session } = useSession();
  return useMutation({
    mutationFn: (input: Parameters<typeof publicMemberRepository.setQrState>[0]) => {
      if (!canManageMemberQr(session?.user, input.publicId.replace(/^vl-/, '')))
        throw new Error('Bạn không có quyền quản lý mã QR của hồ sơ này.');
      return publicMemberRepository.setQrState(input);
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['public-members'] }),
  });
}

export const clanJoinSchema = z.object({
  name: z.string().trim().min(2, 'Nhập họ tên từ 2 ký tự.').max(100),
  birthDate: z.iso
    .date('Nhập ngày sinh hợp lệ.')
    .refine((value) => value <= localCalendarDate(), 'Ngày sinh không thể ở tương lai.'),
  gender: z.enum(['male', 'female', 'other']),
  phone: z
    .string()
    .trim()
    .transform((value) => value.replace(/[\s.-]/g, ''))
    .refine(
      (value) => /^(?:0\d{9,10}|\+84\d{9,10})$/.test(value),
      'Nhập số điện thoại Việt Nam hợp lệ.',
    ),
  email: z.union([z.literal(''), z.email('Email chưa hợp lệ.')]),
  residence: z.string().trim().max(150),
  relationType: z.enum(['paternal', 'maternal', 'marriage', 'unknown']),
  relation: z.string().trim().min(2, 'Mô tả quan hệ với người thân.').max(150),
  relative: z.string().trim().max(150),
  evidence: z.string().trim().min(10, 'Cung cấp thông tin đối chiếu ít nhất 10 ký tự.').max(2000),
  accurate: z.boolean().refine(Boolean, 'Cần xác nhận tính chính xác của thông tin.'),
  consent: z.boolean().refine(Boolean, 'Cần đồng ý sử dụng thông tin để xác minh.'),
});
export type ClanJoinValues = z.infer<typeof clanJoinSchema>;
const relationTypeLabels: Record<ClanJoinValues['relationType'], string> = {
  paternal: 'Huyết thống bên nội',
  maternal: 'Huyết thống bên ngoại',
  marriage: 'Hôn phối',
  unknown: 'Chưa xác định',
};
export const publicClanRepository = {
  async requestJoin(input: ClanJoinValues, expectedUserId?: string) {
    requirePublicAdapter();
    const user = getActiveLocalUser();
    if (!user) throw new Error('Vui lòng đăng nhập trước khi gửi yêu cầu.');
    if (expectedUserId) requireJoinAccount(expectedUserId);
    const values = clanJoinSchema.parse(input);
    const page = await readPublicPage();
    requireJoinAccount(expectedUserId ?? user.id);
    // One canonical write: a second details write could fail after creating a pending request.
    // Contact data and selected documents are not duplicated in browser storage.
    return saveOnboardingRequest(user, {
      kind: 'join',
      clanName: page.name,
      location: page.hometown,
      relation: [
        `Loại quan hệ: ${relationTypeLabels[values.relationType]}.`,
        `Quan hệ: ${values.relation}.`,
        values.relative ? `Người thân được chọn: ${values.relative}.` : '',
        `Thông tin đối chiếu: ${values.evidence}`,
      ]
        .filter(Boolean)
        .join(' '),
    });
  },
};
