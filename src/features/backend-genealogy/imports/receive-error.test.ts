import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/client';
import { receiveError } from './receive-error';

describe('receive code failures', () => {
  it('explains same-clan rejection without claiming expiry', () => {
    const result = receiveError(new ApiError('', 400, 'RECEIVE_CODE_SAME_CLAN'));
    expect(result.message).toContain('chính dòng họ nhận');
    expect(result.message).not.toContain('hết hạn');
    expect(result.code).toBe('RECEIVE_CODE_SAME_CLAN');
  });
  it.each([401, 403, 404, 500, 0])('does not claim the token expired for HTTP %s', (status) => {
    expect(receiveError(new ApiError('', status)).message).not.toContain('Mã nhận đã hết hạn');
  });
});
