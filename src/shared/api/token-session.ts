import { z } from 'zod';

export const tokenPairSchema = z.object({
  accessToken: z.string().min(1).max(16384),
  refreshToken: z.string().min(1).max(16384),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int().positive(),
});
export type TokenPair = z.infer<typeof tokenPairSchema>;
type TokenSession = TokenPair & { epoch: number; expiresAt: number; cookieAccount?: string };
let epoch = 0;
let current: TokenSession | null = null;
export const API_SESSION_ENDED = 'vietlineage:api-session-ended';
export type SessionEndReason = 'cleared' | 'expired';

/** Access tokens and any fallback refresh tokens stay in memory. */
export function beginTokenSession(tokens: TokenPair, cookieAccount?: string) {
  epoch += 1;
  current = {
    ...tokenPairSchema.parse(tokens),
    cookieAccount,
    epoch,
    expiresAt: Date.now() + tokens.expiresIn * 1000,
  };
}
export function readTokenSession(): Readonly<TokenSession> | null {
  return current;
}
export function tokenSessionEpoch() {
  return epoch;
}
export function rotateTokenSession(expectedEpoch: number, tokens: TokenPair) {
  if (!current || epoch !== expectedEpoch) return false;
  current = {
    ...tokenPairSchema.parse(tokens),
    cookieAccount: current.cookieAccount,
    epoch,
    expiresAt: Date.now() + tokens.expiresIn * 1000,
  };
  return true;
}
/**
 * Tabs share one HttpOnly cookie session. When another tab signs out or signs in as someone else,
 * this tab's in-memory copy of that session must end too, or it keeps reading data until its access
 * token expires. Sessions without the shared cookie belong to this tab only and are left alone.
 */
export function endSharedCookieSession(currentAccount: string | null) {
  if (current?.cookieAccount && current.cookieAccount !== currentAccount)
    endTokenSession(current.epoch);
}
export function endTokenSession(expectedEpoch = epoch, reason: SessionEndReason = 'cleared') {
  if (epoch !== expectedEpoch) return;
  current = null;
  epoch += 1;
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent(API_SESSION_ENDED, { detail: reason }));
}
