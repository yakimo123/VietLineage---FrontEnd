import { ApiError } from '@/shared/api/client';

/** Auth endpoints use 400 for a missing refresh cookie, 401/403 for an invalid identity. */
export function isSessionRejection(error: unknown): boolean {
  return error instanceof ApiError && [400, 401, 403].includes(error.status);
}
