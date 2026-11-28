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
export function endTokenSession(expectedEpoch = epoch) {
  if (epoch !== expectedEpoch) return;
  current = null;
  epoch += 1;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(API_SESSION_ENDED));
}
