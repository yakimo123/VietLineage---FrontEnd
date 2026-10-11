import { describe, expect, it, vi } from 'vitest';
import {
  defaultRestorationSettings,
  restorationFileError,
  restorationSettingsSchema,
} from './restoration-schema';
import { restorationRepository } from './restoration-repository';
import { heritageMetadataSchema } from './repository';

describe('phục hồi và quyền riêng tư tư liệu', () => {
  it('chỉ nhận ảnh raster hợp lệ trong giới hạn dung lượng', () => {
    expect(restorationFileError({ type: 'image/jpeg', size: 1024 })).toBeNull();
    expect(restorationFileError({ type: 'image/svg+xml', size: 1024 })).not.toBeNull();
    expect(restorationFileError({ type: 'image/png', size: 0 })).not.toBeNull();
    expect(restorationFileError({ type: 'image/png', size: 21 * 1024 * 1024 })).not.toBeNull();
  });
  it('giữ bản phục hồi riêng tư mặc định và cần đồng ý riêng để chia sẻ', () => {
    expect(defaultRestorationSettings.visibility).toBe('private');
    expect(
      restorationSettingsSchema.safeParse({
        ...defaultRestorationSettings,
        visibility: 'public',
        shareConsent: false,
      }).success,
    ).toBe(false);
    expect(
      restorationSettingsSchema.safeParse({
        ...defaultRestorationSettings,
        visibility: 'family',
        shareConsent: true,
      }).success,
    ).toBe(true);
  });
  it('phải chọn ít nhất một thao tác phục hồi', () => {
    expect(
      restorationSettingsSchema.safeParse({
        ...defaultRestorationSettings,
        denoise: false,
        sharpen: false,
        repair: false,
        colorize: false,
      }).success,
    ).toBe(false);
  });
  it('không giả kết quả AI hoặc gửi ảnh tới dịch vụ ngoài', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    try {
      await expect(
        restorationRepository.request({
          file: null,
          libraryAssetId: 'nghi-thuc-dang-le',
          settings: defaultRestorationSettings,
          rightsConsent: true,
          processingConsent: true,
        }),
      ).rejects.toThrow('chưa được kết nối');
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
    }
  });
  it('không nhận quyền xử lý mặc định', async () => {
    await expect(
      restorationRepository.request({
        file: null,
        libraryAssetId: 'test',
        settings: defaultRestorationSettings,
        rightsConsent: true,
        processingConsent: false,
      }),
    ).rejects.toThrow('chưa đồng ý');
  });
  it('giữ cấu hình AI và quyền chia sẻ riêng cho mỗi tài khoản', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    try {
      restorationRepository.saveSettings(
        { ...defaultRestorationSettings, visibility: 'public', shareConsent: true },
        'account-one',
      );
      expect(restorationRepository.readSettings('account-one').visibility).toBe('public');
      expect(restorationRepository.readSettings('account-two').visibility).toBe('private');
      expect(restorationRepository.readSettings('account-two').shareConsent).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('repository kiểm tra quyền sử dụng ảnh, không chỉ dựa vào checkbox giao diện', async () => {
    await expect(
      restorationRepository.request({
        file: null,
        libraryAssetId: 'sample',
        settings: defaultRestorationSettings,
        rightsConsent: false,
        processingConsent: true,
      }),
    ).rejects.toThrow('quyền sử dụng');
  });
  it('repository từ chối cấu hình công khai chưa có đồng ý chia sẻ riêng', async () => {
    await expect(
      restorationRepository.request({
        file: null,
        libraryAssetId: 'sample',
        settings: { ...defaultRestorationSettings, visibility: 'public', shareConsent: false },
        rightsConsent: true,
        processingConsent: true,
      }),
    ).rejects.toThrow();
  });
  it('thông tin tư liệu phải có tiêu đề và phạm vi hợp lệ', () => {
    expect(
      heritageMetadataSchema.safeParse({
        title: 'Ảnh gia đình',
        description: '',
        historicalDate: 'Khoảng năm 1972',
        visibility: 'private',
        album: '',
      }).success,
    ).toBe(true);
    expect(
      heritageMetadataSchema.safeParse({
        title: '',
        description: '',
        historicalDate: '',
        visibility: 'everyone',
        album: '',
      }).success,
    ).toBe(false);
  });
});
