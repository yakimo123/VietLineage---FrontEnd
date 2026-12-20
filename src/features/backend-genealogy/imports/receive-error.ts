import { ApiError } from '@/shared/api/client';

export function receiveError(error: unknown) {
  const messages: Record<string, string> = {
    RECEIVE_CODE_SAME_CLAN:
      'Bạn đang chọn chính dòng họ nhận. Hãy chuyển sang dòng họ nguồn rồi kiểm tra lại mã.',
    RECEIVE_CODE_EXPIRED: 'Mã nhận đã hết hạn. Nhờ chủ dòng họ nhận tạo mã mới.',
    RECEIVE_CODE_OWNER_CHANGED:
      'Quyền chủ dòng họ nhận đã thay đổi hoặc tài khoản chủ không còn hoạt động. Nhờ chủ hiện tại tạo mã mới.',
    RECEIVE_CODE_INVALID: 'Mã nhận không hợp lệ. Hãy sao chép đầy đủ mã từ dòng họ nhận.',
  };
  if (error instanceof ApiError) {
    const code = error.errorCode ?? `HTTP_${error.status}`;
    const message =
      messages[code] ??
      (error.status === 401
        ? 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'
        : error.status === 403
          ? 'Bạn cần là chủ dòng họ nguồn để kiểm tra mã nhận.'
          : error.status === 404
            ? 'Không tìm thấy dòng họ hoặc chức năng nhận gia phả trên máy chủ.'
            : error.status === 0
              ? 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.'
              : error.status >= 500
                ? 'Máy chủ đang gặp lỗi. Hãy thử lại sau.'
                : 'Máy chủ chưa xác nhận được mã. Kiểm tra mã và dòng họ nguồn đang chọn.');
    return { code, message };
  }
  return {
    code: 'RECEIVE_CODE_CHECK_FAILED',
    message: 'Không kiểm tra được mã. Hãy dán đầy đủ mã nhận và thử lại.',
  };
}
