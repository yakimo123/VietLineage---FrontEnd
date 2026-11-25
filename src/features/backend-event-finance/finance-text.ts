import { ApiError } from '@/shared/api/client';
import type { CashState, Environment, PlanState, WorkState } from './model';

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

export const cashStateLabels: Record<CashState, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  REJECTED: 'Đã từ chối',
};

type PlanAction = 'create' | 'update' | 'approve' | 'open' | 'progress';
export type CashAction = 'cash-create' | 'cash-confirm' | 'cash-reject' | 'cash-refund';
export type FinanceAction = PlanAction | CashAction;
const cashAgain = 'Dữ liệu đã được tải lại; hãy xem rồi chọn lại.';
const cashMessages: Record<CashAction, Record<'changed' | 'state' | 'invalid', string>> = {
  'cash-create': {
    changed:
      'Kế hoạch vừa thay đổi ở nơi khác nên phiếu chưa được ghi. Dữ liệu đã được tải lại; nội dung bạn đang nhập vẫn được giữ, hãy bấm ghi lại.',
    state:
      'Chưa ghi được phiếu: kế hoạch cần đang mở thu và sự kiện đã công bố. Dữ liệu đã được tải lại.',
    invalid:
      'Thông tin phiếu chưa hợp lệ nên chưa được ghi (ví dụ người đóng góp hoặc người nhận tiền không còn trong dòng họ, hoặc ngày nhận ở tương lai). Hãy kiểm tra rồi thử lại.',
  },
  'cash-confirm': {
    changed: `Phiếu vừa được cập nhật ở nơi khác nên chưa xác nhận. ${cashAgain}`,
    state: `Chưa xác nhận được: phiếu không còn chờ xác nhận, hoặc kế hoạch đã quyết toán. ${cashAgain}`,
    invalid: 'Thông tin xác nhận chưa hợp lệ nên chưa được ghi. Hãy kiểm tra rồi thử lại.',
  },
  'cash-reject': {
    changed: `Phiếu vừa được cập nhật ở nơi khác nên chưa từ chối. ${cashAgain}`,
    state: `Chưa từ chối được: phiếu không còn chờ xác nhận, hoặc kế hoạch đã quyết toán. ${cashAgain}`,
    invalid: 'Lý do từ chối chưa hợp lệ nên chưa được ghi. Hãy kiểm tra rồi thử lại.',
  },
  'cash-refund': {
    changed: `Phiếu vừa được cập nhật ở nơi khác nên chưa ghi nhận hoàn tiền. ${cashAgain}`,
    state: `Chưa ghi nhận hoàn tiền được: phiếu cần đã xác nhận và kế hoạch chưa quyết toán. ${cashAgain}`,
    invalid:
      'Thông tin hoàn tiền chưa hợp lệ nên chưa được ghi (ví dụ ngày trả lại ở tương lai). Hãy kiểm tra rồi thử lại.',
  },
};
const proofMessages: Partial<Record<FinanceAction, string>> = {
  'cash-confirm':
    'Kho lưu minh chứng chưa sẵn sàng nên chưa xác nhận được phiếu. Phiếu vẫn chờ xác nhận và chưa cộng vào số đã thu; hãy thử lại sau hoặc báo người quản lý hệ thống.',
  'cash-refund':
    'Kho lưu minh chứng chưa sẵn sàng nên chưa ghi nhận hoàn tiền. Phiếu giữ nguyên; hãy thử lại sau hoặc báo người quản lý hệ thống.',
};
const duplicateMessages: Partial<Record<FinanceAction, string>> = {
  'cash-create':
    'Số phiếu thu này đã có trong dòng họ nên phiếu chưa được ghi. Hãy dùng một số phiếu khác.',
  'cash-refund':
    'Số chứng từ này đã dùng cho một khoản tiền mặt khác của dòng họ nên chưa ghi nhận hoàn tiền. Hãy dùng số khác.',
};

function cashProblem(error: ApiError, action: CashAction) {
  const text = cashMessages[action];
  switch (error.errorCode) {
    case 'EVENT_FINANCE_VERSION_CONFLICT':
      return text.changed;
    case 'EVENT_FINANCE_STATE_CONFLICT':
      return text.state;
    case 'EVENT_FINANCE_COMMAND_CONFLICT':
      return (
        duplicateMessages[action] ??
        `Yêu cầu này trùng với một yêu cầu đã gửi trước đó. ${cashAgain}`
      );
    case 'EVENT_FINANCE_INSUFFICIENT_FUNDS':
      return `Số tiền hoàn vượt phần chưa hoàn của phiếu hoặc số tiền mặt sự kiện đang giữ, hoặc ngày trả lại trước lúc nhận tiền. ${cashAgain}`;
    case 'EVENT_FINANCE_PROOF_REQUIRED':
      return `Tệp minh chứng chưa dùng được (đã hết hạn, đã dùng cho giao dịch khác, hoặc phiếu vừa thay đổi). ${cashAgain}`;
    case 'EVENT_FINANCE_STORAGE_UNAVAILABLE':
      return proofMessages[action] ?? null;
  }
  if (error.status === 400) return text.invalid;
  if (error.status === 403)
    return 'Chỉ chủ dòng họ được ghi nhận và xử lý phiếu thu tiền mặt của sự kiện.';
  if (error.status === 404) return 'Không tìm thấy phiếu hoặc kế hoạch này nữa (có thể đã bị xóa).';
  return null;
}

const stateMessages: Record<PlanAction, string> = {
  create:
    'Sự kiện đã có kế hoạch hoặc đã bị hủy nên chưa tạo được. Kế hoạch đã được tải lại; hãy xem trước khi làm tiếp.',
  update:
    'Kế hoạch không còn là bản nháp nên không sửa được nữa. Kế hoạch đã được tải lại; hãy xem trước khi làm tiếp.',
  approve:
    'Chưa duyệt được: dự toán cần là bản nháp, có hạng mục và tổng lớn hơn 0, và sự kiện chưa bị hủy. Kế hoạch đã được tải lại; hãy xem rồi chọn lại.',
  open: 'Chưa mở thu được: sự kiện cần được công bố và dự toán phải đã duyệt. Kế hoạch đã được tải lại; hãy xem rồi chọn lại.',
  progress: 'Kế hoạch đã quyết toán nên không cập nhật tiến độ được nữa. Kế hoạch đã được tải lại.',
};
const changedMessages: Record<PlanAction, string> = {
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
  if (action.startsWith('cash-')) {
    const message = cashProblem(error, action as CashAction);
    return message ? new ApiError(message, error.status, error.errorCode, error.fields) : error;
  }
  const plan = action as PlanAction;
  const message =
    error.errorCode === 'EVENT_FINANCE_VERSION_CONFLICT'
      ? changedMessages[plan]
      : error.errorCode === 'EVENT_FINANCE_STATE_CONFLICT'
        ? stateMessages[plan]
        : error.errorCode === 'EVENT_FINANCE_COMMAND_CONFLICT'
          ? plan === 'create'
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

/** Opening an evidence file: why it did not open, in the words of the step. */
export function proofViewProblem(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  const message =
    error.errorCode === 'EVENT_FINANCE_STORAGE_UNAVAILABLE'
      ? 'Kho lưu minh chứng chưa sẵn sàng nên chưa mở được tệp. Hãy thử lại sau.'
      : error.errorCode === 'EVENT_FINANCE_PROOF_REQUIRED'
        ? 'Tệp minh chứng này chưa sẵn sàng để xem.'
        : error.status === 403 || error.status === 404
          ? 'Không tìm thấy tệp minh chứng này, hoặc bạn không được xem nó.'
          : null;
  return message ? new ApiError(message, error.status, error.errorCode, error.fields) : error;
}

/** The evidence store is not set up: the form stays, nothing is confirmed without a proof. */
export function storageUnavailable(error: unknown) {
  return error instanceof ApiError && error.errorCode === 'EVENT_FINANCE_STORAGE_UNAVAILABLE';
}
