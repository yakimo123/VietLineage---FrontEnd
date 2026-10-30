import { describe, expect, it, vi } from 'vitest';
import { beginTokenSession, endTokenSession } from '@/shared/api/token-session';
import { readPresentation, writePresentation } from './presentation-store';

const tokens = {
  accessToken: 'fictional-access',
  refreshToken: 'fictional-refresh',
  tokenType: 'Bearer' as const,
  expiresIn: 60,
};

describe('personal tree presentation kept in memory', () => {
  it('stays for the account session and releases its image when the session ends', () => {
    beginTokenSession(tokens);
    const dispose = vi.fn();
    writePresentation('appearance:7:3', { imageUrl: 'blob:local-background' }, dispose);
    expect(readPresentation('appearance:7:3')).toEqual({ imageUrl: 'blob:local-background' });
    endTokenSession();
    expect(readPresentation('appearance:7:3')).toBeUndefined();
    expect(dispose).toHaveBeenCalledWith({ imageUrl: 'blob:local-background' });
  });

  it('never carries one sign-in’s arrangement into the next', () => {
    beginTokenSession(tokens);
    writePresentation('arrangement:7:3:all::20', { present: { 'p:12': { x: 288, y: 272 } } });
    expect(readPresentation('arrangement:7:3:all::20')).toBeDefined();
    beginTokenSession(tokens);
    expect(readPresentation('arrangement:7:3:all::20')).toBeUndefined();
  });
});
