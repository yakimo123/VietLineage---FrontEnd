import { ApiError } from '@/shared/api/client';
import { backendWebsiteRepository as repository } from './repository';
import type { AccessCode } from './model';

/** Look a code up in the owner's list (newest first), one page at a time. */
async function currentCode(clanId: number, codeId: number) {
  for (let page = 0; page < 50; page += 1) {
    const result = await repository.codes(clanId, page);
    const found = result.content.find((code) => code.id === codeId);
    if (found) return found;
    if (result.last) return undefined;
  }
  return undefined;
}

/**
 * Revoke a guest access code. Every use by a guest changes the code's version on the server, so
 * the list the owner is looking at can be a step behind: on a conflict the code is read again and
 * revoked as it now stands, or left as it is when it is no longer active.
 */
export async function revokeCode(
  clanId: number,
  code: { id: number; version: number },
): Promise<AccessCode> {
  try {
    return await repository.revokeCode(clanId, code.id, code.version);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    const current = await currentCode(clanId, code.id);
    if (!current) throw error;
    if (!current.isActive) return current;
    return repository.revokeCode(clanId, current.id, current.version);
  }
}
