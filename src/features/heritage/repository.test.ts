import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heritageRepository, type HeritageMetadata } from './repository';

const identity = vi.hoisted(() => ({ id: 'account-a' as string | null }));
vi.mock('@/features/auth/api/offline-accounts', () => ({
  getActiveLocalUser: () => (identity.id ? { id: identity.id } : null),
}));

const metadata: HeritageMetadata = {
  title: 'Ảnh riêng của tôi',
  description: 'Tư liệu cá nhân',
  historicalDate: '',
  visibility: 'private',
  album: '',
};

describe('heritage local metadata ownership', () => {
  beforeEach(() => {
    identity.id = 'account-a';
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps personal albums and upload metadata separate across accounts', () => {
    heritageRepository.createAlbum('Kỷ niệm riêng');
    heritageRepository.saveMetadata('preview-a', metadata);
    identity.id = 'account-b';
    expect(heritageRepository.readAlbums()).toEqual([]);
    expect(heritageRepository.readMetadata()['preview-a']).toBeUndefined();
    identity.id = 'account-a';
    expect(heritageRepository.readAlbums()).toEqual(['Kỷ niệm riêng']);
    expect(heritageRepository.readMetadata()['preview-a']).toEqual(metadata);
  });

  it('shares only the configured clan fixture metadata', () => {
    heritageRepository.saveMetadata('clan-photo', metadata);
    identity.id = 'account-b';
    expect(heritageRepository.readMetadata()['clan-photo']).toEqual(metadata);
  });

  it('requires an account before writing personal library information', () => {
    identity.id = null;
    expect(() => heritageRepository.createAlbum('Album mới')).toThrow('Đăng nhập');
    expect(() => heritageRepository.saveMetadata('preview-a', metadata)).toThrow('Đăng nhập');
  });
  it('does not leak a personal album name into shared clan metadata', () => {
    expect(() =>
      heritageRepository.saveMetadata('clan-photo', { ...metadata, album: 'Album riêng' }),
    ).toThrow('Album cá nhân');
    expect(heritageRepository.readMetadata()['clan-photo']).toBeUndefined();
    heritageRepository.saveMetadata('preview-a', { ...metadata, album: 'Album riêng' });
    expect(heritageRepository.readMetadata()['preview-a']?.album).toBe('Album riêng');
  });
});
