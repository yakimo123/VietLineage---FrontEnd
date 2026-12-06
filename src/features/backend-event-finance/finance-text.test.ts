import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/client';
import {
  duplicateReference,
  financeProblem,
  needsReload,
  proofViewProblem,
  refusalTitle,
  storageUnavailable,
} from './finance-text';

const refused = (status: number, errorCode?: string) => new ApiError('raw', status, errorCode);

describe('finance refusals in plain words', () => {
  it('says what a stale version means for the step, and keeps the kind of error', () => {
    const result = financeProblem(refused(409, 'EVENT_FINANCE_VERSION_CONFLICT'), 'approve');
    expect(result).toBeInstanceOf(ApiError);
    expect((result as ApiError).message).toMatch(/vừa được cập nhật ở nơi khác nên chưa duyệt/);
    expect((result as ApiError).errorCode).toBe('EVENT_FINANCE_VERSION_CONFLICT');
    expect((result as ApiError).status).toBe(409);
  });
  it('keeps what the owner typed when a save meets a newer plan', () => {
    const result = financeProblem(refused(409, 'EVENT_FINANCE_VERSION_CONFLICT'), 'update');
    expect((result as Error).message).toMatch(/nội dung bạn đang nhập vẫn được giữ/);
  });
  it('explains a state refusal by the step that was refused', () => {
    const open = financeProblem(refused(409, 'EVENT_FINANCE_STATE_CONFLICT'), 'open');
    expect((open as Error).message).toMatch(/sự kiện cần được công bố/);
    const create = financeProblem(refused(409, 'EVENT_FINANCE_STATE_CONFLICT'), 'create');
    expect((create as Error).message).toMatch(/đã có kế hoạch hoặc đã bị hủy/);
  });
  it('names the owner as the only one who may manage the plan', () => {
    const result = financeProblem(refused(403, 'ACCESS_DENIED'), 'approve');
    expect((result as Error).message).toMatch(/Chỉ chủ dòng họ/);
    expect((result as ApiError).status).toBe(403);
  });
  it('leaves other failures as they are', () => {
    const offline = refused(0);
    expect(financeProblem(offline, 'update')).toBe(offline);
    const plain = new Error('x');
    expect(financeProblem(plain, 'update')).toBe(plain);
  });
  it('says why a cash receipt was refused, step by step', () => {
    const message = (status: number, code: string, action: Parameters<typeof financeProblem>[1]) =>
      (financeProblem(refused(status, code), action) as Error).message;
    expect(message(409, 'EVENT_FINANCE_COMMAND_CONFLICT', 'cash-create')).toMatch(
      /Số phiếu thu này đã có trong dòng họ/,
    );
    expect(message(409, 'EVENT_FINANCE_VERSION_CONFLICT', 'cash-create')).toMatch(
      /nội dung bạn đang nhập vẫn được giữ/,
    );
    expect(message(409, 'EVENT_FINANCE_STATE_CONFLICT', 'cash-create')).toMatch(
      /kế hoạch cần đang mở thu và sự kiện đã công bố/,
    );
    expect(message(409, 'EVENT_FINANCE_INSUFFICIENT_FUNDS', 'cash-refund')).toMatch(
      /vượt phần chưa hoàn/,
    );
    expect(message(409, 'EVENT_FINANCE_PROOF_REQUIRED', 'cash-confirm')).toMatch(
      /Tệp minh chứng chưa dùng được/,
    );
    expect(message(409, 'EVENT_FINANCE_COMMAND_CONFLICT', 'cash-refund')).toMatch(
      /Số chứng từ này đã dùng/,
    );
    expect(message(403, 'ACCESS_DENIED', 'cash-reject')).toMatch(/Chỉ chủ dòng họ/);
  });
  it('tells the owner the evidence store is not ready, and that nothing was confirmed', () => {
    const result = financeProblem(
      refused(503, 'EVENT_FINANCE_STORAGE_UNAVAILABLE'),
      'cash-confirm',
    );
    expect((result as Error).message).toMatch(/Kho lưu minh chứng chưa sẵn sàng/);
    expect((result as Error).message).toMatch(/chưa cộng vào số đã thu/);
    expect(storageUnavailable(result)).toBe(true);
    expect(needsReload(result)).toBe(false);
  });
  it('says why an evidence file did not open', () => {
    const store = proofViewProblem(refused(503, 'EVENT_FINANCE_STORAGE_UNAVAILABLE'));
    expect((store as Error).message).toMatch(/chưa mở được tệp/);
    const hidden = proofViewProblem(refused(404, 'RESOURCE_NOT_FOUND'));
    expect((hidden as Error).message).toMatch(/không được xem nó/);
  });
  it('says why an expense step was refused, in the words of that step', () => {
    const message = (status: number, code: string, action: Parameters<typeof financeProblem>[1]) =>
      (financeProblem(refused(status, code), action) as Error).message;
    expect(message(409, 'EVENT_FINANCE_BUDGET_EXCEEDED', 'expense-approve')).toMatch(
      /vượt phần dự toán còn lại của hạng mục/,
    );
    // Round 7, P1-2: never advise writing down less than was really spent.
    const overBudget = message(409, 'EVENT_FINANCE_BUDGET_EXCEEDED', 'expense-approve');
    expect(overBudget).toMatch(/Điều chỉnh dự toán/);
    expect(overBudget).not.toMatch(/bản này chưa hỗ trợ/);
    expect(overBudget).toMatch(/đừng ghi ít hơn số tiền thật/);
    expect(overBudget).not.toMatch(/từ chối để sửa số tiền/);
    expect(message(409, 'EVENT_FINANCE_INSUFFICIENT_FUNDS', 'expense-approve')).toMatch(
      /tiền mặt và chuyển khoản tính riêng/,
    );
    expect(message(409, 'EVENT_FINANCE_INSUFFICIENT_FUNDS', 'expense-return')).toMatch(
      /vượt phần chưa thu hồi/,
    );
    expect(message(409, 'EVENT_FINANCE_VERSION_CONFLICT', 'expense-create')).toMatch(
      /nội dung bạn đang nhập vẫn được giữ/,
    );
    expect(message(409, 'EVENT_FINANCE_VERSION_CONFLICT', 'expense-update')).toMatch(
      /nội dung bạn đang nhập vẫn được giữ/,
    );
    expect(message(409, 'EVENT_FINANCE_VERSION_CONFLICT', 'expense-cancel')).toMatch(
      /vừa được cập nhật ở nơi khác nên chưa hủy/,
    );
    expect(message(409, 'EVENT_FINANCE_STATE_CONFLICT', 'expense-pay')).toMatch(
      /khoản chi cần đã duyệt/,
    );
    expect(message(409, 'EVENT_FINANCE_STATE_CONFLICT', 'expense-create')).toMatch(
      /đang mở thu hoặc đã đóng thu/,
    );
    expect(message(409, 'EVENT_FINANCE_COMMAND_CONFLICT', 'expense-pay')).toMatch(
      /Số chứng từ này đã dùng/,
    );
    expect(message(409, 'EVENT_FINANCE_PROOF_REQUIRED', 'expense-return')).toMatch(
      /Tệp minh chứng chưa dùng được/,
    );
    expect(message(400, 'INVALID_EVENT_FINANCE_REQUEST', 'expense-pay')).toMatch(
      /ngày giờ ở tương lai/,
    );
    expect(message(403, 'ACCESS_DENIED', 'expense-approve')).toMatch(/Chỉ chủ dòng họ/);
    expect(message(503, 'EVENT_FINANCE_STORAGE_UNAVAILABLE', 'expense-pay')).toMatch(
      /tiền vẫn được giữ và chưa tính là đã chi/,
    );
  });
  it('keeps a technical code out of every expense message', () => {
    const codes = [
      'EVENT_FINANCE_VERSION_CONFLICT',
      'EVENT_FINANCE_STATE_CONFLICT',
      'EVENT_FINANCE_COMMAND_CONFLICT',
      'EVENT_FINANCE_INSUFFICIENT_FUNDS',
      'EVENT_FINANCE_BUDGET_EXCEEDED',
      'EVENT_FINANCE_PROOF_REQUIRED',
    ];
    const actions = [
      'expense-create',
      'expense-update',
      'expense-submit',
      'expense-approve',
      'expense-reject',
      'expense-cancel',
      'expense-pay',
      'expense-return',
    ] as const;
    for (const action of actions)
      for (const code of codes) {
        const text = (financeProblem(refused(409, code), action) as Error).message;
        expect(text).not.toMatch(/EVENT_FINANCE|undefined|raw/);
      }
  });
  it('tells a used voucher number apart from a change made elsewhere', () => {
    expect(duplicateReference(refused(409, 'EVENT_FINANCE_COMMAND_CONFLICT'))).toBe(true);
    expect(duplicateReference(refused(409, 'EVENT_FINANCE_VERSION_CONFLICT'))).toBe(false);
    expect(refusalTitle(refused(409, 'EVENT_FINANCE_BUDGET_EXCEEDED'))).toBe('Chưa thực hiện được');
    expect(refusalTitle(refused(409, 'EVENT_FINANCE_VERSION_CONFLICT'))).toBeUndefined();
    expect(refusalTitle(refused(0))).toBeUndefined();
  });
  it('reloads the plan after any conflict, and only then', () => {
    expect(needsReload(refused(409, 'EVENT_FINANCE_COMMAND_CONFLICT'))).toBe(true);
    expect(needsReload(refused(400, 'INVALID_EVENT_FINANCE_REQUEST'))).toBe(false);
    expect(needsReload(new Error('x'))).toBe(false);
  });
});
