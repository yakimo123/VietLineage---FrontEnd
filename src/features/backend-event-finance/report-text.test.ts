import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/client';
import {
  campaignCloseProblem,
  contributionStateLabel,
  financeProblem,
  isProgress,
  operationLabel,
  resultLabel,
} from './finance-text';

const refused = (status: number, errorCode?: string) => new ApiError('raw', status, errorCode);
const text = (value: unknown) => (value as Error).message;
/** As the browser checks pages (tests/support/stitch-replay.ts): no raw codes or jargon. */
const technicalCodes = /\b(?:BE|FE|API)\b|\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/;
const technicalWords = /\b(?:backend|endpoint|token|json|http|undefined|null)\b|máy chủ|phiên bản/i;

describe('closing and settling in plain words', () => {
  it('says what a refused close or settlement still needs', () => {
    expect(text(financeProblem(refused(409, 'EVENT_FINANCE_STATE_CONFLICT'), 'close'))).toMatch(
      /mọi đợt quyên góp chuyển khoản của sự kiện phải đã đóng/,
    );
    const settle = text(financeProblem(refused(409, 'EVENT_FINANCE_STATE_CONFLICT'), 'settle'));
    for (const need of [
      'đã đóng thu',
      'sự kiện đã kết thúc',
      'phiếu tiền mặt chờ xác nhận',
      'khoản chi chưa xong',
      'đợt quyên góp đang mở',
      'yêu cầu hoàn tiền đang xử lý',
      'tiền đang giữ để hoàn',
    ])
      expect(settle).toContain(need);
  });
  it('reloads after a change made elsewhere, and names the owner as the only one who may act', () => {
    expect(text(financeProblem(refused(409, 'EVENT_FINANCE_VERSION_CONFLICT'), 'settle'))).toMatch(
      /vừa được cập nhật ở nơi khác nên chưa quyết toán/,
    );
    expect(text(financeProblem(refused(403, 'ACCESS_DENIED'), 'close'))).toMatch(
      /Chỉ chủ dòng họ được đóng thu và quyết toán/,
    );
    expect(text(financeProblem(refused(400), 'settle'))).toMatch(/Lý do chưa hợp lệ/);
  });
  it('explains a campaign that could not be closed, and leaves a lost answer as it is', () => {
    expect(text(campaignCloseProblem(refused(409, 'DONATION_VERSION_CONFLICT')))).toMatch(
      /vừa được cập nhật ở nơi khác nên chưa đóng/,
    );
    expect(text(campaignCloseProblem(refused(409, 'DONATION_STATE_CONFLICT')))).toMatch(
      /không còn đang mở/,
    );
    const offline = refused(0);
    expect(campaignCloseProblem(offline)).toBe(offline);
  });
});

describe('books in plain words', () => {
  it('names every recorded command and its result, never the raw code', () => {
    for (const operation of [
      'CREATE_PLAN:3:88',
      'UPDATE_PLAN:501',
      'PLAN_APPROVE:501',
      'PLAN_OPEN:501',
      'PLAN_CLOSE:501',
      'PLAN_SETTLE:501',
      'WORK_PROGRESS:611',
      'CREATE_CASH:501',
      'CASH_CONFIRM:801',
      'CASH_REJECT:801',
      'CASH_REFUND:801',
      'CREATE_EXPENSE:501',
      'UPDATE_EXPENSE:701',
      'EXPENSE_SUBMIT:701',
      'EXPENSE_APPROVE:701',
      'EXPENSE_REJECT:701',
      'EXPENSE_CANCEL:701',
      'EXPENSE_RECORD_PAYMENT:701',
      'EXPENSE_RECORD_RETURN:701',
    ]) {
      const label = operationLabel(operation);
      expect(label).not.toBe('Thao tác khác');
      expect(label).not.toMatch(technicalCodes);
      expect(label).not.toMatch(technicalWords);
    }
    expect(operationLabel('PLAN_SETTLE:501')).toBe('Quyết toán');
    expect(operationLabel('SOMETHING_NEW:1')).toBe('Thao tác khác');
    expect(isProgress('WORK_PROGRESS:611')).toBe(true);
    expect(isProgress('PLAN_OPEN:501')).toBe(false);
    expect(resultLabel({ resourceType: 'PLAN', state: 'SETTLED' })).toBe('Đã quyết toán');
    expect(resultLabel({ resourceType: 'BUDGET_ITEM', state: 'DONE' })).toBe('Đã xong');
    expect(resultLabel({ resourceType: 'EXPENSE', state: 'PAID' })).toBe('Đã chi');
    expect(resultLabel({ resourceType: 'PROOF', state: 'READY' })).toBeNull();
  });
  it('names bank and cash pledge states apart', () => {
    expect(contributionStateLabel({ resourceType: 'BANK_DONATION', state: 'PENDING' })).toBe(
      'Chờ đối soát',
    );
    expect(contributionStateLabel({ resourceType: 'CASH_CONTRIBUTION', state: 'PENDING' })).toBe(
      'Chờ xác nhận',
    );
    expect(contributionStateLabel({ resourceType: 'CASH_CONTRIBUTION', state: 'SUCCESS' })).toBe(
      'Chưa rõ trạng thái',
    );
  });
});
