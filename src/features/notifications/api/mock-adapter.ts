import { z } from 'zod';
import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import type { AuthUser } from '@/features/auth/schemas';
import { canManageClan } from '@/features/auth/access';
import type { ClanNotification, NotificationPreferences, NotificationRepository } from '../types';

const fixtures: ClanNotification[] = [
  {
    id: 'proposal-an',
    title: 'Có đề xuất cập nhật hồ sơ cần phê duyệt',
    description: 'Một đề xuất cập nhật tiểu sử của Nguyễn Đình An đang chờ được xem xét.',
    category: 'genealogy',
    familyId: 'nguyen-dinh',
    createdAt: '2026-10-10T03:20:00.000Z',
    read: false,
    needsAction: true,
    target: '/administration/approvals',
    actionLabel: 'Xem đề xuất',
  },
  {
    id: 'contribution-heritage',
    title: 'Thư viện có tư liệu đóng góp mới',
    description: 'Ảnh nghi lễ và các ghi chép cội nguồn đã được bổ sung vào thư viện.',
    category: 'contribution',
    familyId: 'nguyen-dinh',
    createdAt: '2026-10-10T01:00:00.000Z',
    read: false,
    needsAction: false,
    target: '/heritage',
    actionLabel: 'Xem tư liệu',
  },
  {
    id: 'ceremony-reminder',
    title: 'Sắp diễn ra Lễ giỗ Tổ Nguyễn Đình',
    description:
      '08:00 ngày 18/10/2026 tại Nhà thờ họ Nguyễn Đình. Xem chương trình và phản hồi tham dự.',
    category: 'event',
    familyId: 'nguyen-dinh',
    createdAt: '2026-10-09T03:00:00.000Z',
    read: false,
    needsAction: true,
    target: '/events/gio-to-2026',
    actionLabel: 'Xem sự kiện',
  },
  {
    id: 'membership-welcome',
    title: 'Khám phá không gian dòng họ',
    description:
      'Chào mừng bạn đến với không gian dòng họ. Khám phá các hoạt động và kết nối với người thân.',
    category: 'system',
    familyId: 'nguyen-dinh',
    createdAt: '2026-10-09T00:15:00.000Z',
    read: true,
    needsAction: false,
    target: '/dashboard',
    actionLabel: 'Xem bảng điều khiển',
  },
  {
    id: 'family-relationship',
    title: 'Thông tin quan hệ gia đình sẵn sàng để tra cứu',
    description:
      'Xem quan hệ giữa các thành viên từ những liên kết cha mẹ và vợ chồng trong gia phả.',
    category: 'genealogy',
    familyId: 'nguyen-dinh',
    createdAt: '2026-10-08T05:30:00.000Z',
    read: true,
    needsAction: false,
    target: '/tree',
    actionLabel: 'Xem trên cây',
  },
  {
    id: 'public-profile-qr',
    title: 'Chia sẻ hồ sơ phả hệ bằng mã QR',
    description: 'Kiểm tra nội dung công khai trước khi chia sẻ đường dẫn hồ sơ thành viên.',
    category: 'genealogy',
    familyId: 'nguyen-dinh',
    createdAt: '2026-10-06T02:00:00.000Z',
    read: false,
    needsAction: false,
    target: '/members/an/qr',
    actionLabel: 'Xem mã QR',
  },
  {
    id: 'privacy-preferences',
    title: 'Kiểm tra cài đặt quyền riêng tư',
    description: 'Chủ động lựa chọn thông tin được chia sẻ và tùy chọn thông báo của bạn.',
    category: 'system',
    familyId: 'system',
    createdAt: '2026-10-01T03:00:00.000Z',
    read: true,
    needsAction: false,
    target: '/settings/privacy',
    actionLabel: 'Xem cài đặt',
  },
];
const preferencesSchema = z.object({
  inApp: z.boolean(),
  email: z.boolean(),
  events: z.boolean(),
  approvals: z.boolean(),
  contributions: z.boolean(),
});
const defaults: NotificationPreferences = {
  inApp: true,
  email: false,
  events: true,
  approvals: true,
  contributions: true,
};
export function createLocalNotificationRepository(user?: AuthUser): NotificationRepository {
  const scope = `account:${user?.id ?? 'anonymous'}:notifications`;
  const available = fixtures
    .filter(
      (item) =>
        !user ||
        ((item.familyId === 'system' || item.familyId === user.clanId) &&
          (item.id !== 'proposal-an' || canManageClan(user)) &&
          (item.id !== 'public-profile-qr' || !!user.memberId)),
    )
    .map((item) =>
      item.id === 'public-profile-qr' && user?.memberId
        ? { ...item, target: `/members/${user.memberId}/qr` }
        : item,
    );
  function readFlags() {
    return readDemo<Record<string, boolean>>(
      `${scope}.read`,
      {},
      (value): value is Record<string, boolean> =>
        z.record(z.string(), z.boolean()).safeParse(value).success,
    );
  }
  return {
    async list() {
      const flags = readFlags();
      return available.map((item) => ({ ...item, read: flags[item.id] ?? item.read }));
    },
    async markRead(ids, read) {
      const flags = readFlags();
      ids.forEach((id) => {
        if (available.some((item) => item.id === id)) flags[id] = read;
      });
      if (!writeDemo(`${scope}.read`, flags))
        throw new Error('Không lưu được trạng thái thông báo. Vui lòng thử lại.');
    },
    async preferences() {
      return readDemo(
        `${scope}.preferences`,
        defaults,
        (value): value is NotificationPreferences => preferencesSchema.safeParse(value).success,
      );
    },
    async savePreferences(value) {
      if (!writeDemo(`${scope}.preferences`, preferencesSchema.parse(value)))
        throw new Error('Không lưu được cài đặt thông báo. Vui lòng thử lại.');
    },
  };
}
export const localNotificationRepository = createLocalNotificationRepository();
