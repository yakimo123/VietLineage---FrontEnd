import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/client';
import { isSessionRejection } from './session-rejection';

describe('restore-session failures', () => {
  it.each([400, 401, 403])('rejects the session on auth HTTP %s', (status) => {
    expect(isSessionRejection(new ApiError('auth', status))).toBe(true);
  });
  it.each([0, 429, 500, 502, 503])('keeps retry available on temporary HTTP %s', (status) => {
    expect(isSessionRejection(new ApiError('temporary', status))).toBe(false);
  });
});
