import { describe, expect, it } from 'vitest';
import { isChunkLoadError } from './RouteError';

describe('RouteError chunk load detection (N1)', () => {
  it('recognizes dynamic import failures across Chromium, Firefox, and Safari', () => {
    expect(
      isChunkLoadError(
        new TypeError('Failed to fetch dynamically imported module: http://127.0.0.1/events.js'),
      ),
    ).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 12 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/events.css'))).toBe(true);
    expect(isChunkLoadError(new Error('Normal application error'))).toBe(false);
  });
});
