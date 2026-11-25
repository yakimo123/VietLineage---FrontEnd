import { ApiError } from '@/shared/api/client';
import type { Environment, PlanState, WorkState } from './model';

export const planStateLabels: Record<PlanState, string> = {
  DRAFT: 'Bản nháp',
  APPROVED: 'Đã duyệt',
  FUNDRAISING: 'Đang mở thu',
  CLOSED: 'Đã đóng thu',
  SETTLED: 'Đã quyết toán',
};
export const workStateLabels: Record<WorkState, string> = {
  TODO: 'Chưa làm',
  IN_PROGRESS: 'Đang làm',
  DONE: 'Đã xong',
};
export const environmentLabels: Record<Environment, string> = {
  LIVE: 'Tiền thật',
  SANDBOX: 'Thử nghiệm',
};

export type FinanceAction = 'create' | 'update' | 'approve' | 'open' | 'progress';
const stateMessages: Record<FinanceAction, string> = {
  create:
    'Sự kiện đã có kế hoạch hoặc đã bị hủy nên chưa tạo được. Kế hoạch đã được tải lại; hãy xem trước khi làm tiếp.',
  update:
    'Kế hoạch không còn là bản nháp nên không sửa được nữa. Kế hoạch đã được tải lại; hãy xem trước khi làm tiếp.',
  approve:
    'Chưa duyệt được: dự toán cần là bản nháp, có hạng mục và tổng lớn hơn 0, và sự kiện chưa bị hủy. Kế hoạch đã được tải lại; hãy xem rồi chọn lại.',
  open: 'Chưa mở thu được: sự kiện cần được công bố và dự toán phải đã duyệt. Kế hoạch đã được tải lại; hãy xem rồi chọn lại.',
  progress: 'Kế hoạch đã quyết toán nên không cập nhật tiến độ được nữa. Kế hoạch đã được tải lại.',
};
const changedMessages: Record<FinanceAction, string> = {
  create: 'Kế hoạch vừa được tạo ở nơi khác. Kế hoạch đã được tải lại; hãy xem trước khi làm tiếp.',
  update:
    'Kế hoạch vừa được cập nhật ở nơi khác nên chưa lưu. Bản mới nhất đã được tải lại; nội dung bạn đang nhập vẫn được giữ.',
  approve:
    'Kế hoạch vừa được cập nhật ở nơi khác nên chưa duyệt. Kế hoạch đã được tải lại; hãy xem rồi chọn lại.',
  open: 'Kế hoạch vừa được cập nhật ở nơi khác nên chưa mở thu. Kế hoạch đã được tải lại; hãy xem rồi chọn lại.',
  progress:
    'Hạng mục vừa được cập nhật ở nơi khác nên chưa đổi tiến độ. Kế hoạch đã được tải lại; hãy chọn lại.',
};

/**
 * The server answers a refused finance command with a code; the owner reads what it means for
 * this step instead. Status and code are kept, so the error surface still knows its kind.
 */
export function financeProblem(error: unknown, action: FinanceAction): unknown {
  if (!(error instanceof ApiError)) return error;
  const message =
    error.errorCode === 'EVENT_FINANCE_VERSION_CONFLICT'
      ? changedMessages[action]
      : error.errorCode === 'EVENT_FINANCE_STATE_CONFLICT'
        ? stateMessages[action]
        : error.errorCode === 'EVENT_FINANCE_COMMAND_CONFLICT'
          ? action === 'create'
            ? changedMessages.create
            : 'Yêu cầu này trùng với một yêu cầu đã gửi trước đó. Kế hoạch đã được tải lại; hãy xem rồi thử lại.'
          : error.status === 400
            ? 'Thông tin kế hoạch chưa hợp lệ nên chưa được ghi (ví dụ người phụ trách không còn trong dòng họ). Hãy kiểm tra rồi thử lại.'
            : error.status === 403
              ? 'Chỉ chủ dòng họ được lập, sửa và duyệt kế hoạch tài chính của sự kiện.'
              : error.status === 404
                ? 'Không tìm thấy sự kiện hoặc kế hoạch này nữa (có thể đã bị xóa).'
                : null;
  return message ? new ApiError(message, error.status, error.errorCode, error.fields) : error;
}

/** A refusal after which the screen must show the server's latest plan before anything else. */
export function needsReload(error: unknown) {
  return error instanceof ApiError && error.status === 409;
}
