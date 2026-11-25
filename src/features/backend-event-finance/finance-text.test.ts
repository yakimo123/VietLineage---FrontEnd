import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/client';
import { financeProblem, needsReload } from './finance-text';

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
  it('reloads the plan after any conflict, and only then', () => {
    expect(needsReload(refused(409, 'EVENT_FINANCE_COMMAND_CONFLICT'))).toBe(true);
    expect(needsReload(refused(400, 'INVALID_EVENT_FINANCE_REQUEST'))).toBe(false);
    expect(needsReload(new Error('x'))).toBe(false);
  });
});
