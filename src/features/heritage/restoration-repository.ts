import { readDemo, writeDemo } from '@/shared/lib/demo-storage';
import { defaultRestorationSettings, restorationSettingsSchema } from './restoration-schema';
import type { RestorationSettings } from './restoration-schema';

export interface RestorationResult {
  id: string;
  originalAssetId: string;
  restoredUrl: string;
  width: number;
  height: number;
  status: 'review';
}
export interface RestorationRepository {
  readSettings(accountId?: string): RestorationSettings;
  saveSettings(settings: RestorationSettings, accountId?: string): void;
  request(input: {
    file: File | null;
    libraryAssetId?: string;
    settings: RestorationSettings;
    rightsConsent: boolean;
    processingConsent: boolean;
  }): Promise<RestorationResult>;
}
/** Local settings only. Image processing must be implemented by an approved BE service. */
export const restorationRepository: RestorationRepository = {
  readSettings(accountId = 'anonymous') {
    return readDemo(
      `account:${accountId}:restoration.settings`,
      defaultRestorationSettings,
      (value): value is RestorationSettings => restorationSettingsSchema.safeParse(value).success,
    );
  },
  saveSettings(settings, accountId = 'anonymous') {
    if (
      !writeDemo(
        `account:${accountId}:restoration.settings`,
        restorationSettingsSchema.parse(settings),
      )
    )
      throw new Error('Không lưu được tùy chọn trên trình duyệt.');
  },
  async request(input) {
    restorationSettingsSchema.parse(input.settings);
    if (!input.rightsConsent) throw new Error('Bạn chưa xác nhận quyền sử dụng ảnh.');
    if (!input.processingConsent) throw new Error('Bạn chưa đồng ý gửi ảnh cho dịch vụ xử lý.');
    if (!input.file && !input.libraryAssetId) throw new Error('Vui lòng chọn ảnh cần phục hồi.');
    // Deliberately no fetch, simulated AI output, or third-party transmission.
    throw new Error(
      'Dịch vụ phục hồi AI chưa được kết nối. Ảnh chưa được gửi đi và chưa có bản phục hồi. Tùy chọn của bạn vẫn được giữ để tiếp tục khi BE sẵn sàng.',
    );
  },
};
