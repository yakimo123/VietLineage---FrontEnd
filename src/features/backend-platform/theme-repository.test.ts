import { beforeEach, describe, expect, it, vi } from 'vitest';
const apiDataRequest = vi.hoisted(() => vi.fn());
vi.mock('@/shared/api/client', async (original) => ({
  ...(await original<typeof import('@/shared/api/client')>()),
  apiDataRequest,
}));
import {
  themeDraftSchema,
  themeImageUrl,
  themeRepository as repository,
  type ThemeDraft,
} from './theme-repository';

const draft: ThemeDraft = {
  code: 'TEST_THEME',
  name: ' Theme thử ',
  description: ' Mô tả ',
  active: true,
  previewImageUrl: null,
  configuration: {
    layout: 'GARDEN',
    font: 'SERIF',
    primaryColor: '#123456',
    backgroundColor: '#ffffff',
    textColor: '#111111',
    accentColor: '#aa3344',
    backgroundImageUrl: null,
  },
};
describe('Platform website themes', () => {
  beforeEach(() => {
    apiDataRequest.mockReset();
  });
  it('validates editable terms before any write', () => {
    for (const invalid of [
      { ...draft, code: 'bad code' },
      { ...draft, name: ' ' },
      { ...draft, description: '' },
      { ...draft, name: 'a'.repeat(121) },
      { ...draft, configuration: { ...draft.configuration, primaryColor: 'red' } },
      { ...draft, configuration: { ...draft.configuration, layout: 'UNKNOWN' } },
    ]) {
      expect(() => repository.create(invalid as ThemeDraft)).toThrow();
    }
    expect(apiDataRequest).not.toHaveBeenCalled();
  });
  it('keeps DEFAULT active while allowing other themes to be disabled', () => {
    expect(themeDraftSchema.safeParse({ ...draft, code: 'DEFAULT', active: false }).success).toBe(
      false,
    );
    expect(themeDraftSchema.safeParse({ ...draft, active: false }).success).toBe(true);
  });
  it('accepts optional HTTPS images and refuses unsupported or ambiguous URLs', () => {
    expect(themeImageUrl.safeParse(null).success).toBe(true);
    expect(themeImageUrl.safeParse('https://cdn.example.test/theme.jpg').success).toBe(true);
    for (const value of [
      'http://cdn.test/x',
      'javascript:alert(1)',
      '//cdn.test/x',
      'https://user:pass@cdn.test/x',
      'https://cdn.test/x#',
      'https://cdn.test/a b',
      'https://cdn.test/a\n',
      'https://cdn.test/\u0000',
      'https://',
    ]) {
      expect(themeImageUrl.safeParse(value).success, value).toBe(false);
    }
  });
  it('creates trimmed terms using the admin endpoint', async () => {
    await repository.create(draft);
    const [path, , init] = apiDataRequest.mock.calls[0]!;
    expect(path).toBe('/admin/website-themes');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toMatchObject({
      code: 'TEST_THEME',
      name: 'Theme thử',
      description: 'Mô tả',
      previewImageUrl: null,
    });
  });
  it('updates with the displayed version, omits immutable code and explicitly clears images', async () => {
    apiDataRequest.mockResolvedValue({ id: 7, version: 4 });
    await repository.update(7, 3, { ...draft, active: false });
    const [path, , init] = apiDataRequest.mock.calls[0]!;
    expect(path).toBe('/admin/website-themes/7');
    expect(init.method).toBe('PATCH');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      version: 3,
      active: false,
      previewImageUrl: null,
      configuration: { backgroundImageUrl: null },
    });
    expect(body).not.toHaveProperty('code');
  });
  it('refuses details and update responses for another theme', async () => {
    apiDataRequest.mockResolvedValue({ id: 8 });
    await expect(repository.detail(7)).rejects.toThrow('không đúng theme');
    await expect(repository.update(7, 0, draft)).rejects.toThrow('không đúng theme');
  });
  it('validates IDs, versions and pagination before calling the API', async () => {
    expect(() => repository.list(-1)).toThrow();
    await expect(repository.detail(0)).rejects.toThrow();
    await expect(repository.update(1, -1, draft)).rejects.toThrow();
    expect(apiDataRequest).not.toHaveBeenCalled();
    await repository.list(1);
    expect(apiDataRequest.mock.calls[0]?.[0]).toBe('/admin/website-themes?page=1&size=20');
  });
  it('preserves server refusals instead of reporting successful persistence', async () => {
    const refused = new Error('conflict');
    apiDataRequest.mockRejectedValue(refused);
    await expect(repository.update(7, 1, draft)).rejects.toBe(refused);
  });
});
