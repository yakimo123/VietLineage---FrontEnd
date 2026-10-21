const roleTexts: Record<string, string> = {
  CLAN_ADMINISTRATOR: 'Quản trị dòng họ',
  CLAN_MANAGER: 'Quản lý dòng họ',
  CLAN_MEMBER: 'Thành viên dòng họ',
};
const roleHints: Record<string, string> = {
  CLAN_ADMINISTRATOR: 'Người điều hành không gian dòng họ.',
  CLAN_MANAGER: 'Người hỗ trợ điều phối công việc chung.',
  CLAN_MEMBER: 'Thành viên tham gia, xem và góp ý nội dung.',
};

/** A clan title in Vietnamese; titles describe responsibility, not extra server rights. */
export function roleText(code?: string | null, fallback?: string | null) {
  return (code && roleTexts[code]) || fallback || 'Thành viên dòng họ';
}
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
