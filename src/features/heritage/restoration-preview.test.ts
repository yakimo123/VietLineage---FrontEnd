import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/features/auth/schemas';
import type { HeritageItem } from './heritage-data';
import {
  createRestorationPreviewRepository,
  initialRestorationPreview,
  RESTORATION_PREVIEW_ID,
  RESTORATION_PREVIEW_IMAGE,
  RESTORATION_PREVIEW_TITLE,
  transitionRestorationPreview,
} from './restoration-preview';

const user: AuthUser = {
  id: 'local-member',
  fullName: 'Thành viên thử nghiệm',
  email: 'member@example.test',
  role: 'member',
  clanId: 'nguyen-dinh',
};
const savedItem: HeritageItem = {
  id: RESTORATION_PREVIEW_ID,
  title: RESTORATION_PREVIEW_TITLE,
  description: 'Mẫu giao diện',
  image: RESTORATION_PREVIEW_IMAGE,
  alt: 'Ảnh mẫu',
  category: 'Ảnh xem thử',
  preview: true,
  kind: 'image',
  visibility: 'private',
  mimeType: 'image/jpeg',
  fileName: 'sample.jpg',
};

function harness() {
  let active: AuthUser | null = user;
  let mock = true;
  const loadSample = vi.fn(
    async () => new Blob(['fictional-test-image-bytes'], { type: 'image/jpeg' }),
  );
  const validateImage = vi.fn(async () => undefined);
  const listPersonal = vi.fn(async (): Promise<HeritageItem[]> => []);
  const savePersonal = vi.fn(async () => undefined);
  const repository = createRestorationPreviewRepository({
    activeUser: () => active,
    mockEnabled: () => mock,
    loadSample,
    validateImage,
    listPersonal,
    savePersonal,
  });
  return {
    repository,
    loadSample,
    validateImage,
    listPersonal,
    savePersonal,
    setUser: (value: AuthUser | null) => {
      active = value;
    },
    setMock: (value: boolean) => {
      mock = value;
    },
  };
}

describe('separate restoration result UI preview', () => {
  it('tracks review, acceptance and save without any processing/AI-success state', () => {
    expect(initialRestorationPreview.status).toBe('review');
    const accepted = transitionRestorationPreview(initialRestorationPreview, { type: 'accept' });
    expect(accepted.status).toBe('accepted');
    const saved = transitionRestorationPreview(accepted, { type: 'saved' });
    expect(saved.status).toBe('saved');
    expect(transitionRestorationPreview(saved, { type: 'review-again' })).toEqual(
      initialRestorationPreview,
    );
  });
  it('requires acceptance before save and review before changing a decision', () => {
    expect(() =>
      transitionRestorationPreview(initialRestorationPreview, { type: 'saved' }),
    ).toThrow(/chấp nhận/);
    const rejected = transitionRestorationPreview(initialRestorationPreview, {
      type: 'reject',
      reason: 'Giữ lại bản gốc.',
    });
    expect(rejected).toEqual({ status: 'rejected', reason: 'Giữ lại bản gốc.' });
    expect(() => transitionRestorationPreview(rejected, { type: 'accept' })).toThrow(/Mở lại/);
    expect(() =>
      transitionRestorationPreview(initialRestorationPreview, { type: 'reject', reason: '   ' }),
    ).toThrow(/lý do/);
    expect(() =>
      transitionRestorationPreview(initialRestorationPreview, {
        type: 'reject',
        reason: 'a'.repeat(501),
      }),
    ).toThrow();
  });
  it('never accepts pending/rejected/saved states as permission to store a sample', async () => {
    const context = harness();
    for (const status of ['review', 'rejected', 'saved'] as const)
      await expect(
        context.repository.save(user.id, { status, privateConsent: true }),
      ).rejects.toThrow(/chấp nhận/);
    expect(context.loadSample).not.toHaveBeenCalled();
    expect(context.savePersonal).not.toHaveBeenCalled();
  });
  it('requires explicit private-storage consent independent of processing/share choices', async () => {
    const context = harness();
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: false }),
    ).rejects.toThrow(/đồng ý lưu riêng tư/);
    expect(context.loadSample).not.toHaveBeenCalled();
    expect(context.savePersonal).not.toHaveBeenCalled();
  });
  it('rejects API mode and changed identities before loading or storing anything', async () => {
    const context = harness();
    context.setMock(false);
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow(/chế độ FE/);
    context.setMock(true);
    context.setUser(null);
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow(/Phiên tài khoản/);
    context.setUser({ ...user, id: 'other' });
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow(/Phiên tài khoản/);
    expect(context.loadSample).not.toHaveBeenCalled();
    expect(context.savePersonal).not.toHaveBeenCalled();
  });
  it('stores only the shipped sample under an account scope with explicit sample labels and private metadata', async () => {
    const context = harness();
    const result = await context.repository.save(user.id, {
      status: 'accepted',
      privateConsent: true,
    });
    expect(result).toEqual({ id: RESTORATION_PREVIEW_ID, alreadySaved: false });
    expect(context.loadSample).toHaveBeenCalledTimes(1);
    expect(context.savePersonal).toHaveBeenCalledTimes(1);
    const [accountId, item, file] = context.savePersonal.mock.calls[0] as unknown as [
      string,
      HeritageItem,
      File,
    ];
    expect(accountId).toBe(user.id);
    expect(item.visibility).toBe('private');
    expect(item.title).toBe(RESTORATION_PREVIEW_TITLE);
    expect(item.description).toContain('không phải ảnh đã phục hồi bởi AI');
    expect(item.image).toBe(RESTORATION_PREVIEW_IMAGE);
    expect(item.preview).toBe(true);
    expect(file.name).toContain('[Mau-giao-dien]');
    expect(file.type).toBe('image/jpeg');
    expect(context.validateImage).toHaveBeenCalledWith(file);
  });
  it('does not duplicate a previously stored fixture or download it again', async () => {
    const context = harness();
    context.listPersonal.mockResolvedValue([savedItem]);
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).resolves.toEqual({ id: RESTORATION_PREVIEW_ID, alreadySaved: true });
    expect(context.loadSample).not.toHaveBeenCalled();
    expect(context.savePersonal).not.toHaveBeenCalled();
  });
  it('honors existing personal library capacity without fetching or overwriting files', async () => {
    const context = harness();
    context.listPersonal.mockResolvedValue(
      Array.from({ length: 6 }, (_, index) => ({ ...savedItem, id: `own-${index}` })),
    );
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow(/6 tư liệu/);
    expect(context.loadSample).not.toHaveBeenCalled();
    expect(context.savePersonal).not.toHaveBeenCalled();
  });
  it('rechecks the active account after asynchronous sample loading', async () => {
    const context = harness();
    context.loadSample.mockImplementation(async () => {
      context.setUser({ ...user, id: 'other-account' });
      return new Blob(['data'], { type: 'image/jpeg' });
    });
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow(/Phiên tài khoản/);
    expect(context.savePersonal).not.toHaveBeenCalled();
  });
  it('does not save corrupt, wrong-type or oversized sample assets', async () => {
    const context = harness();
    for (const blob of [
      new Blob([], { type: 'image/jpeg' }),
      new Blob(['text'], { type: 'text/html' }),
      new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: 'image/jpeg' }),
    ]) {
      context.loadSample.mockResolvedValue(blob);
      await expect(
        context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
      ).rejects.toThrow(/không hợp lệ/);
    }
    expect(context.savePersonal).not.toHaveBeenCalled();
  });
  it('surfaces load, decode and storage failures rather than showing a saved state', async () => {
    const context = harness();
    context.loadSample.mockRejectedValueOnce(new Error('Thiếu ảnh mẫu'));
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow('Thiếu ảnh mẫu');
    context.validateImage.mockRejectedValueOnce(new Error('Ảnh hỏng'));
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow('Ảnh hỏng');
    context.savePersonal.mockRejectedValueOnce(new Error('Bộ nhớ đầy'));
    await expect(
      context.repository.save(user.id, { status: 'accepted', privateConsent: true }),
    ).rejects.toThrow('Bộ nhớ đầy');
  });
});
