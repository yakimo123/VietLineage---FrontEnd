const roleTexts: Record<string, string> = {
  CLAN_ADMINISTRATOR: 'Quản trị dòng họ',
  CLAN_MANAGER: 'Quản lý dòng họ',
  CLAN_MEMBER: 'Thành viên dòng họ',
};
/**
 * What each title lets a person do in this version. The server checks permissions.
 * CLAN_ADMINISTRATOR is reserved for the current clan owner; the server confirms ownership.
 */
const roleHints: Record<string, string> = {
  CLAN_ADMINISTRATOR:
    'Chủ dòng họ duy nhất. Có quyền quản trị dòng họ, duyệt đề xuất, quản lý quan hệ gia phả, cấu hình website và tài chính. Chỉ chuyển vai trò này qua Chuyển quyền sở hữu.',
  CLAN_MANAGER:
    'Được thêm, sửa hồ sơ thành viên; quản lý sự kiện, bài viết; xem và xử lý phản ánh. Duyệt đề xuất, sửa quan hệ gia phả, cấu hình website và tài chính vẫn do chủ dòng họ làm.',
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
