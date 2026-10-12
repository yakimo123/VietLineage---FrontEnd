import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

test.use({ viewport: { width: 1440, height: 1000 } });

test('public editor rejects empty and corrupt images without replacing the existing gia huy', async ({
  page,
}) => {
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const image = page.getByRole('img', { name: 'Gia huy đang chọn', exact: true });
  const original = await image.getAttribute('src');
  const picker = page.getByLabel('Chọn ảnh gia huy', { exact: true });
  await picker.setInputFiles({ name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
  await expect(page.getByRole('alert')).toContainText('không rỗng');
  await expect(image).toHaveAttribute('src', original!);
  await picker.setInputFiles({
    name: 'corrupt.png',
    mimeType: 'image/png',
    buffer: Buffer.from('This is text, not a PNG.'),
  });
  await expect(page.getByRole('alert')).toContainText('bị hỏng');
  await expect(image).toHaveAttribute('src', original!);
});

test('pending image cannot be saved and a discarded selection cannot overwrite the restored draft', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) {
      setTimeout(() => read.call(this, file), 800);
    };
  });
  await signInAccount(page);
  await page.goto('/administration/public-page');
  const image = page.getByRole('img', { name: 'Gia huy đang chọn', exact: true });
  const original = await image.getAttribute('src');
  const picker = page.getByLabel('Chọn ảnh gia huy', { exact: true });
  await picker.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: 'Lưu bản nháp', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Áp dụng xem trước', exact: true })).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: 'Đang kiểm tra ảnh' })).toBeVisible();
  await page.getByRole('button', { name: 'Hủy thay đổi', exact: true }).click();
  // Let the deliberately delayed FileReader finish: cancelled results must stay ignored.
  await page.waitForTimeout(1100);
  await expect(image).toHaveAttribute('src', original!);
  await expect(page.getByRole('button', { name: 'Hủy thay đổi', exact: true })).toBeDisabled();
  await picker.setInputFiles({ name: 'new-logo.png', mimeType: 'image/png', buffer: png });
  await expect(image).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(page.getByRole('button', { name: 'Lưu bản nháp', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(
    page.getByText(
      'Đã lưu bản nháp vào trình duyệt này. Trang công khai xem trước chưa thay đổi.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole('img', { name: 'Gia huy đang chọn', exact: true })).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/,
  );
});

test('choosing a library cover supersedes a pending upload', async ({ page }) => {
  await page.addInitScript(() => {
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) {
      setTimeout(() => read.call(this, file), 1200);
    };
  });
  await signInAccount(page);
  await page.goto('/administration/public-page');
  await page.getByLabel('Chọn ảnh bìa', { exact: true }).setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await page.getByRole('button', { name: 'Chọn từ thư viện', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Chọn ảnh từ thư viện di sản' })
    .getByRole('button')
    .filter({ hasText: 'Nếp nhà xưa' })
    .click();
  await page.waitForTimeout(1500);
  await expect(page.locator('.public-editor-cover')).toHaveCSS(
    'background-image',
    /stitch-login-house\.jpg/,
  );
  await expect(page.getByRole('button', { name: 'Lưu bản nháp', exact: true })).toBeEnabled();
});
