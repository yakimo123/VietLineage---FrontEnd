import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import type { AuthUser } from '@/features/auth/schemas';
import { isMockMode } from '@/shared/config/env';
import { readImageFile } from '@/shared/lib/image-file';
import type { HeritageItem } from './heritage-data';
import { loadUploadedHeritage, saveUploadedHeritage } from './uploaded-files';

/** This is the same shipped picture on both sides. CSS effects are presentation, not AI. */
export const RESTORATION_PREVIEW_IMAGE = '/assets/stitch-family-memory.jpg';
export const RESTORATION_PREVIEW_ID = 'restoration-ui-sample-family-memory-v1';
export const RESTORATION_PREVIEW_TITLE = '[Mẫu giao diện] Ký ức gia đình';
export const RESTORATION_PREVIEW_FILENAME = '[Mau-giao-dien]-ky-uc-gia-dinh.jpg';

export type RestorationPreviewState = {
  status: 'review' | 'accepted' | 'rejected' | 'saved';
  reason: string;
};
export type RestorationPreviewDecision =
  | { type: 'accept' }
  | { type: 'reject'; reason: string }
  | { type: 'review-again' }
  | { type: 'saved' };

export const initialRestorationPreview: RestorationPreviewState = { status: 'review', reason: '' };
export function transitionRestorationPreview(
  state: RestorationPreviewState,
  decision: RestorationPreviewDecision,
): RestorationPreviewState {
  if (decision.type === 'review-again') return { ...initialRestorationPreview };
  if (decision.type === 'saved') {
    if (state.status !== 'accepted') throw new Error('Cần chấp nhận mẫu giao diện trước khi lưu.');
    return { ...state, status: 'saved' };
  }
  if (state.status !== 'review') throw new Error('Mở lại bước đánh giá trước khi đổi quyết định.');
  if (decision.type === 'accept') return { status: 'accepted', reason: '' };
  const reason = decision.reason.trim();
  if (reason.length < 5 || reason.length > 500)
    throw new Error('Nhập lý do đánh giá từ 5 đến 500 ký tự.');
  return { status: 'rejected', reason };
}

type PreviewDependencies = {
  activeUser?: () => AuthUser | null;
  mockEnabled?: () => boolean;
  loadSample?: () => Promise<Blob>;
  validateImage?: (file: File) => Promise<unknown>;
  listPersonal?: (accountId: string) => Promise<HeritageItem[]>;
  savePersonal?: (accountId: string, item: HeritageItem, file: File) => Promise<void>;
};

async function loadShippedSample() {
  // A fixed same-origin static asset only; never accept a provider URL or the uploaded source file.
  const response = await fetch(RESTORATION_PREVIEW_IMAGE, {
    credentials: 'same-origin',
    redirect: 'error',
  });
  if (!response.ok)
    throw new Error('Không tải được ảnh mẫu cục bộ. Thử lại hoặc kiểm tra tài nguyên ứng dụng.');
  return response.blob();
}

/** Personal preview-file storage only; no AI request, job billing, credits, or sharing. */
export function createRestorationPreviewRepository(dependencies: PreviewDependencies = {}) {
  const activeUser = dependencies.activeUser ?? getActiveLocalUser;
  const mockEnabled = dependencies.mockEnabled ?? (() => isMockMode);
  const loadSample = dependencies.loadSample ?? loadShippedSample;
  const validateImage = dependencies.validateImage ?? readImageFile;
  const listPersonal = dependencies.listPersonal ?? loadUploadedHeritage;
  const savePersonal = dependencies.savePersonal ?? saveUploadedHeritage;

  function requireIdentity(expectedId: string) {
    if (!mockEnabled())
      throw new Error(
        'Lưu ảnh mẫu trên thiết bị chỉ bật trong chế độ FE minh họa. Thư viện thật cần API.',
      );
    const user = activeUser();
    if (!user || user.id !== expectedId)
      throw new Error('Phiên tài khoản đã thay đổi. Chưa lưu ảnh mẫu vào thư viện đang mở.');
    return user;
  }

  return {
    async save(
      expectedId: string,
      input: { status: RestorationPreviewState['status']; privateConsent: boolean },
    ) {
      requireIdentity(expectedId);
      if (input.status !== 'accepted')
        throw new Error('Cần chấp nhận mẫu giao diện trước khi lưu.');
      if (input.privateConsent !== true)
        throw new Error('Cần đồng ý lưu riêng tư ảnh mẫu trên thiết bị.');
      const existing = await listPersonal(expectedId);
      existing.forEach((item) => {
        if (item.image.startsWith('blob:')) URL.revokeObjectURL(item.image);
      });
      requireIdentity(expectedId);
      const saved = existing.find((item) => item.id === RESTORATION_PREVIEW_ID);
      if (saved) return { id: saved.id, alreadySaved: true };
      if (existing.length >= 6)
        throw new Error(
          'Thư viện cá nhân đã có 6 tư liệu minh họa. Xóa bớt tư liệu không cần thiết rồi thử lại.',
        );
      const blob = await loadSample();
      requireIdentity(expectedId);
      if (blob.type !== 'image/jpeg' || blob.size < 1 || blob.size > 8 * 1024 * 1024)
        throw new Error('Ảnh mẫu không hợp lệ. Không lưu tệp rỗng, sai định dạng hoặc quá 8 MB.');
      const file = new File([blob], RESTORATION_PREVIEW_FILENAME, { type: 'image/jpeg' });
      await validateImage(file);
      requireIdentity(expectedId);
      const item: HeritageItem = {
        id: RESTORATION_PREVIEW_ID,
        title: RESTORATION_PREVIEW_TITLE,
        description:
          'Ảnh gia đình đi kèm ứng dụng để thử giao diện xem, đánh giá và lưu kết quả. Đây là ảnh mẫu gốc, không phải ảnh đã phục hồi bởi AI và không sử dụng ảnh do bạn tải lên.',
        image: RESTORATION_PREVIEW_IMAGE,
        alt: 'Ảnh gia đình minh họa cho giao diện kết quả, không phải sản phẩm AI',
        category: 'Ảnh xem thử',
        preview: true,
        kind: 'image',
        mimeType: 'image/jpeg',
        fileName: RESTORATION_PREVIEW_FILENAME,
        visibility: 'private',
      };
      await savePersonal(expectedId, item, file);
      requireIdentity(expectedId);
      return { id: item.id, alreadySaved: false };
    },
  };
}

export const restorationPreviewRepository = createRestorationPreviewRepository();
