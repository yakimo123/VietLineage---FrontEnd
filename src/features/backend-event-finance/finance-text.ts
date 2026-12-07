import { ApiError } from '@/shared/api/client';
import type {
  CashState,
  Contribution,
  EntryKind,
  Environment,
  ExpenseState,
  PayMethod,
  PlanState,
  WorkState,
} from './model';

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
  LIVE: 'Chính thức',
  SANDBOX: 'Tự động',
};

export const cashStateLabels: Record<CashState, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  REJECTED: 'Đã từ chối',
};

export const expenseStateLabels: Record<ExpenseState, string> = {
  DRAFT: 'Bản nháp',
  SUBMITTED: 'Chờ duyệt',
  APPROVED: 'Đã duyệt, chờ chi',
  REJECTED: 'Bị từ chối',
  CANCELLED: 'Đã hủy',
  PAID: 'Đã chi',
};
export const payMethodLabels: Record<PayMethod, string> = {
  CASH: 'Tiền mặt',
  BANK_TRANSFER: 'Chuyển khoản',
};

// Báo cáo, sổ thu chi và lịch sử (tài liệu 15 mục 8).
export const entryKindLabels: Record<EntryKind, string> = {
  CASH_RECEIPT: 'Thu tiền mặt',
  CASH_REFUND: 'Hoàn tiền mặt cho người đóng góp',
  EXPENSE_PAYMENT: 'Chi tiền',
  EXPENSE_RETURN: 'Thu hồi tiền đã chi',
};
/** Whether an entry brought money into the event (+) or took it out (−). */
export const entryIncoming: Record<EntryKind, boolean> = {
  CASH_RECEIPT: true,
  CASH_REFUND: false,
  EXPENSE_PAYMENT: false,
  EXPENSE_RETURN: true,
};
export const contributionSourceLabels: Record<Contribution['source'], string> = {
  SEPAY_SANDBOX: 'Chuyển khoản ngân hàng',
  SEPAY: 'Chuyển khoản ngân hàng',
  OWNER_ATTESTED: 'Chủ dòng họ ghi nhận',
};
const bankStateLabels: Partial<Record<Contribution['state'], string>> = {
  PENDING: 'Chờ đối soát',
  SUCCESS: 'Đã ghi nhận',
  FAILED: 'Không được ghi nhận',
  REFUNDED: 'Đã hoàn',
};
/** Bank and cash pledges name their states apart (the donation and the cash receipt). */
export function contributionStateLabel(row: Pick<Contribution, 'resourceType' | 'state'>) {
  const label =
    row.resourceType === 'CASH_CONTRIBUTION'
      ? (cashStateLabels as Partial<Record<Contribution['state'], string>>)[row.state]
      : bankStateLabels[row.state];
  return label ?? 'Chưa rõ trạng thái';
}
const operationLabels: Record<string, string> = {
  CREATE_PLAN: 'Lập kế hoạch',
  UPDATE_PLAN: 'Sửa dự toán nháp',
  PLAN_APPROVE: 'Duyệt dự toán',
  PLAN_OPEN: 'Mở thu đóng góp',
  PLAN_CLOSE: 'Đóng thu',
  PLAN_AUTO_CLOSE: 'Tự động đóng thu',
  PLAN_REVISE_BUDGET: 'Điều chỉnh dự toán',
  PLAN_COLLECTION_DEADLINE: 'Đặt hạn đóng thu',
  PLAN_SETTLE: 'Quyết toán',
  WORK_PROGRESS: 'Cập nhật tiến độ hạng mục',
  CREATE_CASH: 'Ghi phiếu thu tiền mặt',
  CASH_CONFIRM: 'Xác nhận phiếu thu',
  CASH_REJECT: 'Từ chối phiếu thu',
  CASH_REFUND: 'Ghi nhận hoàn tiền mặt',
  CREATE_EXPENSE: 'Ghi khoản chi',
  UPDATE_EXPENSE: 'Sửa khoản chi',
  EXPENSE_SUBMIT: 'Trình duyệt khoản chi',
  EXPENSE_APPROVE: 'Duyệt khoản chi',
  EXPENSE_REJECT: 'Từ chối khoản chi',
  EXPENSE_CANCEL: 'Hủy khoản chi',
  EXPENSE_RECORD_PAYMENT: 'Ghi nhận đã chi',
  EXPENSE_RECORD_RETURN: 'Ghi nhận thu hồi',
};
/** A recorded command (`PLAN_APPROVE:501`, `CASH_CONFIRM:801`…) in plain words. */
export const operationLabel = (operation: string) =>
  operationLabels[operation.split(':')[0]!] ?? 'Thao tác khác';
/** Progress updates carry no reason of the owner's; the server notes one in English. */
export const isProgress = (operation: string) => operation.startsWith('WORK_PROGRESS:');
const resultLabels: Record<string, Partial<Record<string, string>>> = {
  PLAN: planStateLabels,
  CASH_CONTRIBUTION: cashStateLabels,
  EXPENSE: expenseStateLabels,
  BUDGET_ITEM: workStateLabels,
};
/** What a command left its resource in, e.g. “Đã duyệt”; null for a kind not known here. */
export const resultLabel = (result: { resourceType: string; state: string }) =>
  resultLabels[result.resourceType]?.[result.state] ?? null;

type PlanAction = 'create' | 'update' | 'approve' | 'open' | 'progress' | 'close' | 'settle';
export type CashAction = 'cash-create' | 'cash-confirm' | 'cash-reject' | 'cash-refund';
export type ExpenseAction =
  | 'expense-create'
  | 'expense-update'
  | 'expense-submit'
  | 'expense-approve'
  | 'expense-reject'
  | 'expense-cancel'
  | 'expense-pay'
  | 'expense-return';
export type FinanceAction = PlanAction | CashAction | ExpenseAction;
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

const expenseAgain = 'Dữ liệu đã được tải lại; hãy xem rồi chọn lại.';
type ExpenseStep = Exclude<ExpenseAction, 'expense-create' | 'expense-update'>;
const expenseVerbs: Record<ExpenseStep, string> = {
  'expense-submit': 'trình duyệt',
  'expense-approve': 'duyệt chi',
  'expense-reject': 'từ chối',
  'expense-cancel': 'hủy',
  'expense-pay': 'ghi nhận đã chi',
  'expense-return': 'ghi nhận thu hồi',
};
const expenseChanged: Record<'expense-create' | 'expense-update', string> = {
  'expense-create':
    'Kế hoạch vừa thay đổi ở nơi khác nên khoản chi chưa được ghi. Dữ liệu đã được tải lại; nội dung bạn đang nhập vẫn được giữ, hãy bấm lưu lại.',
  'expense-update':
    'Khoản chi vừa được cập nhật ở nơi khác nên chưa lưu. Bản mới nhất đã được tải lại; nội dung bạn đang nhập vẫn được giữ, hãy xem rồi bấm lưu lại.',
};
const expenseStates: Record<ExpenseAction, string> = {
  'expense-create':
    'Chưa ghi được khoản chi: kế hoạch cần đang mở thu hoặc đã đóng thu và chưa quyết toán. Dữ liệu đã được tải lại.',
  'expense-update':
    'Không sửa được nữa: chỉ sửa khoản chi bản nháp hoặc bị từ chối, khi kế hoạch chưa quyết toán. Dữ liệu đã được tải lại.',
  'expense-submit': `Chưa trình duyệt được: khoản chi cần là bản nháp và kế hoạch chưa quyết toán. ${expenseAgain}`,
  'expense-approve': `Chưa duyệt được: khoản chi cần đang chờ duyệt và kế hoạch chưa quyết toán. ${expenseAgain}`,
  'expense-reject': `Chưa từ chối được: khoản chi cần đang chờ duyệt và kế hoạch chưa quyết toán. ${expenseAgain}`,
  'expense-cancel': `Chưa hủy được: khoản chi đã chi hoặc đã hủy, hoặc kế hoạch đã quyết toán. ${expenseAgain}`,
  'expense-pay': `Chưa ghi nhận đã chi được: khoản chi cần đã duyệt và kế hoạch chưa quyết toán. ${expenseAgain}`,
  'expense-return': `Chưa ghi nhận thu hồi được: khoản chi cần đã chi và kế hoạch chưa quyết toán. ${expenseAgain}`,
};

function expenseProblem(error: ApiError, action: ExpenseAction) {
  const step = action === 'expense-create' || action === 'expense-update' ? null : action;
  switch (error.errorCode) {
    case 'EVENT_FINANCE_VERSION_CONFLICT':
      return step
        ? `Khoản chi vừa được cập nhật ở nơi khác nên chưa ${expenseVerbs[step]}. ${expenseAgain}`
        : expenseChanged[action as keyof typeof expenseChanged];
    case 'EVENT_FINANCE_STATE_CONFLICT':
      return expenseStates[action];
    case 'EVENT_FINANCE_BUDGET_EXCEEDED':
      return 'Chưa duyệt được: số tiền vượt phần dự toán còn lại của hạng mục (đã tính các khoản đã duyệt và đã chi). Mở Kế hoạch & dự toán và chọn Điều chỉnh dự toán; đừng ghi ít hơn số tiền thật. Khoản chi vẫn chờ duyệt: chỉ từ chối khi số tiền bị nhập nhầm, hoặc hủy khoản chi. Dữ liệu đã được tải lại.';
    case 'EVENT_FINANCE_INSUFFICIENT_FUNDS':
      return action === 'expense-return'
        ? `Số tiền thu hồi vượt phần chưa thu hồi của khoản chi, hoặc ngày nhận lại trước lúc chi. ${expenseAgain}`
        : 'Chưa duyệt được: số tiền sự kiện đang có theo hình thức chi này không đủ (tiền mặt và chuyển khoản tính riêng, đã trừ phần đang giữ cho các khoản đã duyệt). Khoản chi vẫn chờ duyệt. Dữ liệu đã được tải lại.';
    case 'EVENT_FINANCE_PROOF_REQUIRED':
      return `Tệp minh chứng chưa dùng được (đã hết hạn, đã dùng cho giao dịch khác, hoặc khoản chi vừa thay đổi). ${expenseAgain}`;
    case 'EVENT_FINANCE_COMMAND_CONFLICT':
      return action === 'expense-pay' || action === 'expense-return'
        ? 'Số chứng từ này đã dùng cho một giao dịch khác của dòng họ (cùng hình thức tiền mặt hoặc chuyển khoản). Hãy dùng số khác.'
        : `Yêu cầu này trùng với một yêu cầu đã gửi trước đó. ${expenseAgain}`;
    case 'EVENT_FINANCE_STORAGE_UNAVAILABLE':
      return action === 'expense-pay'
        ? 'Kho lưu minh chứng chưa sẵn sàng nên chưa ghi nhận đã chi. Khoản chi vẫn đã duyệt, tiền vẫn được giữ và chưa tính là đã chi; hãy thử lại sau hoặc báo người quản lý hệ thống.'
        : action === 'expense-return'
          ? 'Kho lưu minh chứng chưa sẵn sàng nên chưa ghi nhận thu hồi. Khoản chi giữ nguyên; hãy thử lại sau hoặc báo người quản lý hệ thống.'
          : null;
  }
  if (error.status === 400)
    return !step
      ? 'Thông tin khoản chi chưa hợp lệ nên chưa được ghi (ví dụ hạng mục không còn trong dự toán). Hãy kiểm tra rồi thử lại.'
      : step === 'expense-pay' || step === 'expense-return'
        ? 'Thông tin chưa hợp lệ nên chưa được ghi (ví dụ ngày giờ ở tương lai). Hãy kiểm tra rồi thử lại.'
        : 'Lý do chưa hợp lệ nên chưa được ghi. Hãy kiểm tra rồi thử lại.';
  if (error.status === 403)
    return 'Chỉ chủ dòng họ được lập, duyệt và ghi nhận khoản chi của sự kiện.';
  if (error.status === 404)
    return 'Không tìm thấy khoản chi, hạng mục hoặc kế hoạch này nữa (có thể đã bị xóa).';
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
  close:
    'Chưa đóng thu được: kế hoạch cần đang mở thu, và mọi đợt quyên góp chuyển khoản của sự kiện phải đã đóng. Dữ liệu đã được tải lại; hãy xem rồi chọn lại.',
  settle:
    'Chưa quyết toán được: cần đã đóng thu, sự kiện đã kết thúc, và không còn phiếu tiền mặt chờ xác nhận, khoản chi chưa xong, đợt quyên góp đang mở, đóng góp chuyển khoản chờ đối soát, yêu cầu hoàn tiền đang xử lý hay tiền đang giữ để hoàn. Dữ liệu đã được tải lại; hãy xem các việc còn dở rồi thử lại.',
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
  close:
    'Kế hoạch vừa được cập nhật ở nơi khác nên chưa đóng thu. Dữ liệu đã được tải lại; hãy xem rồi chọn lại.',
  settle:
    'Kế hoạch vừa được cập nhật ở nơi khác nên chưa quyết toán. Dữ liệu đã được tải lại; hãy xem rồi chọn lại.',
};
const settlementStep = (action: PlanAction) => action === 'close' || action === 'settle';

/**
 * The server answers a refused finance command with a code; the owner reads what it means for
 * this step instead. Status and code are kept, so the error surface still knows its kind.
 */
export function financeProblem(error: unknown, action: FinanceAction): unknown {
  if (!(error instanceof ApiError)) return error;
  if (error.errorCode === 'EVENT_FINANCE_COLLECTION_ENDED') {
    return new ApiError('Đã đến hạn đóng thu của sự kiện.', error.status, error.errorCode);
  }
  if (error.errorCode === 'EVENT_FINANCE_EVENT_END_REQUIRED') {
    return new ApiError(
      'Cần bổ sung ngày và giờ kết thúc sự kiện trước khi quyết toán.',
      error.status,
      error.errorCode,
    );
  }
  if (action.startsWith('cash-') || action.startsWith('expense-')) {
    const message = action.startsWith('cash-')
      ? cashProblem(error, action as CashAction)
      : expenseProblem(error, action as ExpenseAction);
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
            ? settlementStep(plan)
              ? 'Lý do chưa hợp lệ nên chưa được ghi. Hãy kiểm tra rồi thử lại.'
              : 'Thông tin kế hoạch chưa hợp lệ nên chưa được ghi (ví dụ người phụ trách không còn trong dòng họ). Hãy kiểm tra rồi thử lại.'
            : error.status === 403
              ? settlementStep(plan)
                ? 'Chỉ chủ dòng họ được đóng thu và quyết toán tài chính của sự kiện.'
                : 'Chỉ chủ dòng họ được lập, sửa và duyệt kế hoạch tài chính của sự kiện.'
              : error.status === 404
                ? 'Không tìm thấy sự kiện hoặc kế hoạch này nữa (có thể đã bị xóa).'
                : null;
  return message ? new ApiError(message, error.status, error.errorCode, error.fields) : error;
}

/** Closing a bank campaign of the event from the settlement steps (the donation module answers). */
export function campaignCloseProblem(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  const message =
    error.errorCode === 'DONATION_VERSION_CONFLICT'
      ? 'Đợt quyên góp vừa được cập nhật ở nơi khác nên chưa đóng. Danh sách đã được tải lại; hãy xem rồi chọn lại.'
      : error.errorCode === 'DONATION_STATE_CONFLICT'
        ? 'Đợt quyên góp không còn đang mở nên không cần đóng nữa. Danh sách đã được tải lại.'
        : error.status === 403
          ? 'Chỉ chủ dòng họ được đóng đợt quyên góp.'
          : error.status === 404
            ? 'Không tìm thấy đợt quyên góp này nữa.'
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

/** A voucher number the clan already used: nothing changed, the owner only types another one. */
export function duplicateReference(error: unknown) {
  return error instanceof ApiError && error.errorCode === 'EVENT_FINANCE_COMMAND_CONFLICT';
}

/** A refusal (over budget, not enough money, wrong state…) is not a change made elsewhere. */
export function refusalTitle(error: unknown) {
  return error instanceof ApiError &&
    error.status === 409 &&
    error.errorCode !== 'EVENT_FINANCE_VERSION_CONFLICT'
    ? 'Chưa thực hiện được'
    : undefined;
}
