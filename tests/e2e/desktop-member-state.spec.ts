import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

test.use({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Bangkok' });
test.skip(({ isMobile }) => isMobile, 'Desktop member states; mobile optimization is deferred.');

test('member portrait rejects empty/corrupt bytes and keeps the latest decoded selection', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) {
      setTimeout(
        () => read.call(this, file),
        file instanceof File && file.name === 'slow.png' ? 900 : 0,
      );
    };
  });
  await signInAccount(page, 'contributor@example.test');
  await page.goto('/members/new');
  const picker = page.getByLabel('Chọn ảnh đại diện thành viên', { exact: true });
  await picker.setInputFiles({ name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
  await expect(page.getByRole('alert')).toContainText('không rỗng');
  await expect(picker).toHaveAttribute('aria-describedby', 'member-portrait-error');
  await picker.setInputFiles({
    name: 'corrupt.png',
    mimeType: 'image/png',
    buffer: Buffer.from('This is not a valid image.'),
  });
  await expect(page.getByRole('alert')).toContainText('bị hỏng');
  await expect(page.getByRole('img', { name: 'Ảnh đại diện xem trước', exact: true })).toHaveCount(
    0,
  );

  await picker.setInputFiles({ name: 'slow.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: 'Lưu thành viên', exact: true })).toBeDisabled();
  const latest = Buffer.concat([png, Buffer.from('latest-selection')]);
  await picker.setInputFiles({ name: 'latest.png', mimeType: 'image/png', buffer: latest });
  const image = page.getByRole('img', { name: 'Ảnh đại diện xem trước', exact: true });
  const latestSource = `data:image/png;base64,${latest.toString('base64')}`;
  await expect(image).toHaveAttribute('src', latestSource);
  // Drain the deliberately delayed older reader, not a production timing dependency.
  await page.waitForTimeout(1100);
  await expect(image).toHaveAttribute('src', latestSource);
  await expect(page.getByRole('button', { name: 'Lưu thành viên', exact: true })).toBeEnabled();
});

test('restoring a member draft invalidates pending portrait reads and edit errors identify their fields', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) {
      setTimeout(() => read.call(this, file), 900);
    };
  });
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung/edit');
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  const picker = page.getByLabel('Chọn ảnh đại diện hồ sơ', { exact: true });
  await picker.setInputFiles({ name: 'slow.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: 'Lưu nháp', exact: true })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Gửi đề xuất chỉnh sửa', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await page.waitForTimeout(1100);
  await expect(page.getByRole('img', { name: 'Ảnh đại diện hồ sơ', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lưu nháp', exact: true })).toBeEnabled();

  const name = page.getByRole('textbox', { name: /^Họ và tên \*/ });
  await name.fill('');
  await page.getByRole('button', { name: 'Gửi đề xuất chỉnh sửa', exact: true }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAttribute('aria-describedby', 'edit-fullName-error');
  await expect(page.locator('#edit-fullName-error')).toContainText('2 ký tự');
  await name.fill('Nguyễn Đình Hùng');
  await page.getByRole('button', { name: 'Gửi đề xuất chỉnh sửa', exact: true }).click();
  const reason = page.getByPlaceholder(
    'Mô tả thông tin cần sửa và nguồn đối chiếu (ít nhất 10 ký tự).',
  );
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAttribute('aria-describedby', 'edit-reason-error');
  await expect(page.locator('#edit-reason-error')).toContainText('10 ký tự');
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({
    path: testInfo.outputPath('member-edit-validation-1440.png'),
    fullPage: true,
  });
});

test('newborn date limits use the local calendar after midnight instead of yesterday UTC', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-10-11T17:30:00Z') });
  await signInAccount(page, 'contributor@example.test');
  await page.goto('/members/new');
  const birth = page.getByLabel('Ngày sinh *', { exact: true });
  await expect(birth).toHaveAttribute('max', '2026-10-12');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Nguyễn Đình Bình Minh');
  await birth.fill('2026-10-12');
  await page.getByRole('combobox', { name: 'Đời thứ *', exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-[^/]+\?created=1$/);
  const memberId = new URL(page.url()).pathname.split('/').at(-1)!;
  await page.goto(`/members/${memberId}/edit`);
  await expect(page.getByLabel('Ngày sinh *', { exact: true })).toHaveAttribute(
    'max',
    '2026-10-12',
  );
});
