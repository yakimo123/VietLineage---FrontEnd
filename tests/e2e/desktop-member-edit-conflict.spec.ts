import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });

test('a stale direct member edit preserves its draft without overwriting a newer record', async ({
  page,
  context,
}, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first member conflict protection');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
  await page.goto('/members/new');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Nguyễn Đình Kiểm Tra');
  await page.getByLabel('Ngày sinh *', { exact: true }).fill('1990-01-02');
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-[^/]+\?created=1$/);
  const memberId = new URL(page.url()).pathname.split('/').at(-1)!;
  await page.goto(`/members/${memberId}/edit`);
  const secondTab = await context.newPage();
  await signInAccount(secondTab);
  await secondTab.goto(`/members/${memberId}/edit`);
  await expect(secondTab.getByLabel('Nghề nghiệp', { exact: true })).toHaveValue('');
  await page.getByLabel('Nghề nghiệp', { exact: true }).fill('Nghề nghiệp mới từ tab thứ nhất');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\?updated=1$/);
  const localStory = 'Câu chuyện đang nhập riêng ở tab thứ hai, cần giữ lại khi có xung đột.';
  await secondTab.getByLabel('Tiểu sử', { exact: true }).fill(localStory);
  await secondTab.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(secondTab.getByRole('alert')).toContainText('Hồ sơ đã thay đổi');
  await expect(secondTab).toHaveURL(new RegExp(`/members/${memberId}/edit$`));
  await expect(secondTab.getByLabel('Tiểu sử', { exact: true })).toHaveValue(localStory);
  const stored = await secondTab.evaluate((id) => {
    const state = JSON.parse(localStorage.getItem('vietlineage.demo.v1.member-state')!);
    return state.updates.find((member: { id: string }) => member.id === id);
  }, memberId);
  expect(stored.occupation).toBe('Nghề nghiệp mới từ tab thứ nhất');
  expect(stored.biography).toBe('');
  expect(
    await secondTab.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await secondTab.close();
});
