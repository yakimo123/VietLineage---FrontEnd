import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Bangkok' });
test.skip(({ isMobile }) => isMobile, 'Desktop member-form data safety.');

const portrait = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

function leaveDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?', exact: true });
}

function resetDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
}

async function stay(page: Page) {
  await page.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
}

async function startCreate(page: Page) {
  await signInAccount(page, 'contributor@example.test');
  await page.goto('/members');
  await page
    .locator('.members-page .page-heading')
    .getByRole('link', { name: 'Thêm thành viên', exact: true })
    .click();
  await expect(page).toHaveURL(/\/members\/new$/);
}

async function fillNewMember(page: Page) {
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Nguyễn Đình Bản Nhập');
  await page.getByLabel('Ngày sinh *', { exact: true }).fill('2000-05-21');
}

async function failStorageWrite(page: Page, suffix: string) {
  await page.evaluate((keySuffix) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === `vietlineage.demo.v1.${keySuffix}`)
        throw new DOMException('Test storage quota failure', 'QuotaExceededError');
      write.call(this, key, value);
    };
  }, suffix);
}

test('new member cancel, sidebar and browser Back ask before discarding and stay retains input', async ({
  page,
}) => {
  await startCreate(page);
  const name = page.getByLabel('Họ và tên *', { exact: true });
  await name.fill('Bản nhập chưa lưu');
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
  await expect(name).toHaveValue('Bản nhập chưa lưu');
  await page
    .locator('.desktop-sidebar')
    .getByRole('link', { name: 'Sự kiện dòng họ', exact: true })
    .click();
  await expect(leaveDialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(name).toHaveValue('Bản nhập chưa lưu');
  await page.evaluate(() => window.history.back());
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
  await expect(page).toHaveURL(/\/members\/new$/);
  await expect(name).toHaveValue('Bản nhập chưa lưu');
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await leaveDialog(page).getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/members$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('new member portrait-only and privacy-only changes are guarded without false positives after reverting', async ({
  page,
}) => {
  await startCreate(page);
  const privacy = page.getByRole('switch');
  await privacy.uncheck();
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
  await expect(privacy).not.toBeChecked();
  await privacy.check();
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(page).toHaveURL(/\/members$/);
  await page
    .locator('.members-page .page-heading')
    .getByRole('link', { name: 'Thêm thành viên', exact: true })
    .click();
  await page.getByLabel('Chọn ảnh đại diện thành viên', { exact: true }).setInputFiles({
    name: 'portrait.png',
    mimeType: 'image/png',
    buffer: portrait,
  });
  await expect(page.getByRole('img', { name: 'Ảnh đại diện xem trước' })).toBeVisible();
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
  await expect(page.getByRole('img', { name: 'Ảnh đại diện xem trước' })).toHaveAttribute(
    'src',
    `data:image/png;base64,${portrait.toString('base64')}`,
  );
});

test('successful member creation releases the guard before navigating to the saved profile', async ({
  page,
}) => {
  await startCreate(page);
  await fillNewMember(page);
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-[^/]+\?created=1$/);
  await expect(page.locator('.member-profile-title h1')).toHaveText('Nguyễn Đình Bản Nhập');
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('failed member creation preserves all inputs and keeps navigation protected', async ({
  page,
}) => {
  await startCreate(page);
  await fillNewMember(page);
  await page.getByRole('switch').uncheck();
  await failStorageWrite(page, 'members');
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Trình duyệt chưa cho phép lưu dữ liệu');
  await expect(page.getByLabel('Họ và tên *', { exact: true })).toHaveValue('Nguyễn Đình Bản Nhập');
  await expect(page.getByRole('switch')).not.toBeChecked();
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
  await expect(page.getByLabel('Ngày sinh *', { exact: true })).toHaveValue('2000-05-21');
});

test('edit reason and evidence changes outside RHF guard cancel and persist in an account-scoped draft', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung/edit');
  const reason = page.getByPlaceholder(
    'Mô tả thông tin cần sửa và nguồn đối chiếu (ít nhất 10 ký tự).',
  );
  await reason.fill('Lý do riêng chưa gửi xét duyệt');
  await page.getByLabel('Tài liệu minh chứng').setInputFiles({
    name: 'minh-chung.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-test-evidence-name-only'),
  });
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
  await expect(reason).toHaveValue('Lý do riêng chưa gửi xét duyệt');
  await expect(page.getByText('Tên minh chứng đã lưu: minh-chung.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Đã lưu nháp cục bộ');
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/hung$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  await page.goto('/members/hung/edit');
  await page.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await expect(reason).toHaveValue('Lý do riêng chưa gửi xét duyệt');
  await expect(page.getByText('Tên minh chứng đã lưu: minh-chung.pdf')).toBeVisible();
  await expect(page.locator('.member-edit-dirty')).toHaveCount(0);
  await reason.fill('Chỉnh thêm sau khi khôi phục');
  await page.getByRole('link', { name: 'Hủy', exact: true }).click();
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
});

test('restoring an edit draft confirms before replacing newer unsaved content', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung/edit');
  const name = page.getByRole('textbox', { name: /^Họ và tên \*/ });
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await name.fill('Tên mới chưa lưu');
  await page.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await expect(resetDialog(page)).toBeVisible();
  await stay(page);
  await expect(name).toHaveValue('Tên mới chưa lưu');
  await page.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await resetDialog(page).getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(name).toHaveValue('Nguyễn Đình Hùng');
  await expect(page).toHaveURL(/\/members\/hung\/edit$/);
  await expect(page.locator('.member-edit-dirty')).toHaveCount(0);
});

test('personal reason-only reset requires confirmation, and submitted proposals are clean without applying data', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung');
  const form = page.locator('.member-personal-form');
  const reason = form.getByRole('textbox', { name: 'Lý do cập nhật *', exact: true });
  await reason.fill('Lý do chưa gửi');
  await form.getByRole('button', { name: 'Hủy thay đổi', exact: true }).click();
  await expect(resetDialog(page)).toBeVisible();
  await stay(page);
  await expect(reason).toHaveValue('Lý do chưa gửi');
  await form.getByRole('button', { name: 'Hủy thay đổi', exact: true }).click();
  await resetDialog(page).getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(reason).toHaveValue('');
  await form.getByRole('textbox', { name: 'Họ và tên *', exact: true }).fill('Tên đề xuất đã lưu');
  await reason.fill('Đối chiếu lại thông tin trên bản gia phả.');
  await form.getByRole('button', { name: 'Gửi đề xuất cập nhật', exact: true }).click();
  await expect(form.getByRole('status')).toContainText('gia phả chưa thay đổi');
  await expect(page.locator('.member-profile-title h1')).toHaveText('Nguyễn Đình Hùng');
  await expect(form.locator('.member-edit-dirty')).toHaveCount(0);
  await page
    .locator('.desktop-sidebar')
    .getByRole('link', { name: 'Cây gia phả', exact: true })
    .click();
  await expect(page).toHaveURL(/\/tree$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});

test('a failed personal proposal keeps unsaved values and rearms the guard after an earlier success', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung');
  const form = page.locator('.member-personal-form');
  const name = form.getByRole('textbox', { name: 'Họ và tên *', exact: true });
  const reason = form.getByRole('textbox', { name: 'Lý do cập nhật *', exact: true });
  await name.fill('Tên gửi đề xuất lần một');
  await reason.fill('Đối chiếu lại thông tin trong gia đình.');
  await form.getByRole('button', { name: 'Gửi đề xuất cập nhật', exact: true }).click();
  await expect(form.getByRole('status')).toContainText('gia phả chưa thay đổi');
  await name.fill('Tên nhập sau lần gửi thành công');
  await reason.fill('Cập nhật tiếp nhưng hồ sơ đã có đề xuất chờ duyệt.');
  await form.getByRole('button', { name: 'Gửi đề xuất cập nhật', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('đã có đề xuất đang chờ duyệt');
  await page
    .locator('.desktop-sidebar')
    .getByRole('link', { name: 'Sự kiện dòng họ', exact: true })
    .click();
  await expect(leaveDialog(page)).toBeVisible();
  await stay(page);
  await expect(name).toHaveValue('Tên nhập sau lần gửi thành công');
  await expect(reason).toHaveValue('Cập nhật tiếp nhưng hồ sơ đã có đề xuất chờ duyệt.');
  await expect(page.locator('.member-profile-title h1')).toHaveText('Nguyễn Đình Hùng');
});

test('a paused new-member save locks fields and cannot be discarded while processing', async ({
  page,
  context,
}) => {
  await startCreate(page);
  await fillNewMember(page);
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
    await expect(page.locator('.member-create-form')).toHaveAttribute('aria-busy', 'true');
    for (const field of await page.locator('.member-create-form input, select, textarea').all())
      await expect(field).toBeDisabled();
    await page.getByRole('link', { name: 'Hủy', exact: true }).click();
    const pending = page.getByRole('dialog', { name: 'Đang lưu thay đổi', exact: true });
    await expect(pending).toBeVisible();
    await expect(pending.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toHaveCount(0);
    await stay(page);
  } finally {
    await context.setOffline(false);
  }
  await expect(page).toHaveURL(/\/members\/demo-[^/]+\?created=1$/);
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});
