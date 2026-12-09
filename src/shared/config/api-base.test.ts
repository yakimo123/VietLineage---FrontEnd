import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from './api-base';

describe('production session proxy', () => {
  it.each(['https://giaphaviet.site', 'https://www.giaphaviet.site'])(
    'uses the existing same-origin rewrite at %s',
    (origin) => {
      expect(resolveApiBaseUrl('https://api.giaphaviet.site/api/v1', origin)).toBe('/api/v1');
      expect(resolveApiBaseUrl('', origin)).toBe('/api/v1');
    },
  );
  it('preserves staging, local and explicit alternative API settings', () => {
    expect(resolveApiBaseUrl('https://api.giaphaviet.site/api/v1', 'http://localhost:5173')).toBe(
      'https://api.giaphaviet.site/api/v1',
    );
    expect(resolveApiBaseUrl('/api/v1', 'http://localhost:5173')).toBe('/api/v1');
    expect(resolveApiBaseUrl('https://staging.example/api/v1', 'https://giaphaviet.site')).toBe(
      'https://staging.example/api/v1',
    );
  });
});
