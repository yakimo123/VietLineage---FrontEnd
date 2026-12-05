const roleTexts: Record<string, string> = {
  CLAN_ADMINISTRATOR: 'Quản trị dòng họ',
  CLAN_MANAGER: 'Quản lý dòng họ',
  CLAN_MEMBER: 'Thành viên dòng họ',
};
/**
 * What each title lets a person do in this version (round 7, P0-4). The server checks every
 * task: besides the owner, only a manager reviews reports; nothing else depends on a title.
 */
const roleHints: Record<string, string> = {
  CLAN_ADMINISTRATOR:
    'Ở bản này đây chỉ là danh xưng, chưa có quyền ghi riêng. Thêm, sửa hồ sơ, duyệt đề xuất và sự kiện vẫn do chủ dòng họ làm.',
  CLAN_MANAGER:
    'Ở bản này được xem và xử lý phản ánh của dòng họ. Thêm, sửa hồ sơ, duyệt đề xuất và sự kiện vẫn do chủ dòng họ làm.',
  CLAN_MEMBER: 'Xem gia phả và sự kiện; gửi đề xuất chỉnh sửa và phản ánh.',
};

/** A clan title in Vietnamese; titles describe responsibility, not extra server rights. */
export function roleText(code?: string | null, fallback?: string | null) {
  return (code && roleTexts[code]) || fallback || 'Thành viên dòng họ';
}
/** What the title lets its holder do in this version; '' for a title the app does not know. */
export function roleHint(code?: string | null) {
  return (code && roleHints[code]) || '';
}

export const membershipTexts: Record<string, string> = {
  ACTIVE: 'Đang hoạt động',
  PENDING: 'Chờ xác nhận',
  INACTIVE: 'Tạm ngưng',
  REMOVED: 'Đã rời dòng họ',
  BANNED: 'Bị chặn',
};
export const invitationTexts: Record<string, string> = {
  PENDING: 'Đang chờ phản hồi',
  ACCEPTED: 'Đã tham gia',
  DECLINED: 'Đã từ chối',
  EXPIRED: 'Đã hết hạn',
  CANCELLED: 'Đã hủy',
};
