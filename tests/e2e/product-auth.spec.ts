import { expect, test, type Page } from '@playwright/test';
import { registerAccount, signInAccount } from './auth-helpers';

async function logout(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: 'Mở menu', exact: true }).click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/(login)?$/);
}

test('Home là trang mở đầu, không có nút bỏ qua đăng nhập hay chọn màn demo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Mỗi gia đình là một câu chuyện/ })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('product-home.png'), fullPage: true });
  await expect(page.getByRole('link', { name: /Danh mục 36 màn hình/ })).toHaveCount(0);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Vào không gian demo/ })).toHaveCount(0);
  await page.goto('/screens');
  await expect(
    page.getByRole('heading', { name: 'Chưa tìm thấy trang bạn cần', exact: true }),
  ).toBeVisible();
});

test('sai mật khẩu bị từ chối, đăng nhập và tải lại giữ đúng danh tính', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('admin@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('IncorrectPassword123!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await signInAccount(page, 'member@example.test');
  await expect(page.getByRole('heading', { name: 'Chào bạn, Nguyễn Đình Hùng' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chào bạn, Nguyễn Đình Hùng' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Thêm thành viên', exact: true })).toHaveCount(0);
  await page.goto('/administration');
  await expect(
    page.getByRole('heading', { name: 'Không có quyền quản trị dòng họ' }),
  ).toBeVisible();
});

test('đăng xuất khóa lại trang riêng tư và không dùng chung cài đặt giữa tài khoản', async ({
  page,
  isMobile,
}) => {
  await signInAccount(page);
  await page.goto('/settings/privacy');
  await page.getByRole('radio', { name: /^Chia sẻ bằng mã truy cập/ }).check();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await logout(page, isMobile);
  await page.goto('/members');
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  await signInAccount(page, 'member@example.test');
  await page.goto('/settings/privacy');
  await expect(page.getByRole('radio', { name: /^Riêng tư/ })).toBeChecked();
});

test('ghi nhớ đăng nhập quyết định phiên có dùng được ở tab mới hay không', async ({
  page,
  context,
}) => {
  await signInAccount(page, 'admin@example.test', true);
  const second = await context.newPage();
  await second.goto('/dashboard');
  await expect(second.getByRole('heading', { name: 'Chào bạn, Nguyễn Đình An' })).toBeVisible();
  await second.close();
});

test('tài khoản thành viên chỉ đề xuất sửa hồ sơ liên kết, không sửa người khác hoặc thu hồi QR', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/an/edit');
  await expect(page.getByRole('heading', { name: 'Không có quyền chỉnh sửa hồ sơ' })).toBeVisible();
  await page.goto('/members/hung/edit');
  await expect(page.getByRole('heading', { name: 'Cập nhật thành viên' })).toBeVisible();
  await page.goto('/members/an/qr');
  await expect(page.getByRole('button', { name: 'Vô hiệu hóa mã QR' })).toBeDisabled();
});

test('tài khoản mới chưa vào được gia phả; tạo dòng họ chỉ lưu yêu cầu, không giả cấp quyền', async ({
  page,
}) => {
  await registerAccount(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/join$/);
  await page.getByLabel('Mã mời tham gia').fill('INVALID-CODE');
  await page.getByRole('button', { name: 'Kiểm tra mã mời', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Mã mời không đúng');
  await page.getByRole('button', { name: 'Tạo dòng họ mới', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Đề nghị khởi tạo dòng họ', exact: true });
  await dialog.getByLabel('Tên dòng họ', { exact: true }).fill('Dòng họ thử mới');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Lưu đề nghị khởi tạo', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Yêu cầu của bạn' })).toContainText(
    'Dòng họ thử mới',
  );
  await page.reload();
  await expect(page.getByRole('region', { name: 'Yêu cầu của bạn' })).toContainText('Chờ xử lý');
  await page.goto('/members');
  await expect(page).toHaveURL(/\/join$/);
});

test('tài khoản đăng ký đăng xuất và đăng nhập lại bằng đúng mật khẩu', async ({ page }) => {
  await registerAccount(page);
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill('new-member@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('OnlyTestPass123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByText('Thành viên mới', { exact: true })).toBeVisible();
});

test('phiên không ghi nhớ hết hạn sau thời gian cho phép', async ({ page }) => {
  await signInAccount(page);
  await page.clock.setFixedTime(new Date(Date.now() + 13 * 60 * 60 * 1000));
  await page.reload();
  await expect(page).toHaveURL(/\/login\?returnTo=/);
});

test('đổi tài khoản ở tab khác không giữ form riêng tư của người trước', async ({
  page,
  context,
}) => {
  await signInAccount(page, 'admin@example.test', true);
  await page.goto('/settings/privacy');
  await page.getByRole('radio', { name: /^Chia sẻ bằng mã truy cập/ }).check();
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  const another = await context.newPage();
  await signInAccount(another, 'member@example.test', true);
  await expect(page.getByRole('radio', { name: /^Riêng tư/ })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeDisabled();
  await another.close();
});
