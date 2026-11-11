import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first guard audit');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAccount(page);
});

async function editPrivacy(page: import('@playwright/test').Page) {
  await page.goto('/settings/privacy');
  const toggle = page.getByRole('checkbox', { name: 'Nhắc lịch sự kiện', exact: true });
  await toggle.uncheck();
  await expect(page.locator('.privacy-save-badge')).toHaveText('Chưa lưu');
  return toggle;
}

test('sidebar cancellation keeps draft and restores focus, confirmed leave drops only unsaved input', async ({
  page,
}) => {
  const toggle = await editPrivacy(page);
  const link = page.getByRole('link', { name: 'Thành viên gia phả', exact: true });
  await link.click();
  const dialog = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/privacy$/);
  await expect(dialog.getByRole('button', { name: 'Tiếp tục chỉnh sửa' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Bỏ thay đổi', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(link).toBeFocused();
  await expect(toggle).not.toBeChecked();
  await link.click();
  await dialog.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page).toHaveURL(/\/members$/);
  await page.getByRole('link', { name: 'Cài đặt dòng họ', exact: true }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Nhắc lịch sự kiện', exact: true }),
  ).toBeChecked();
});

test('Back is guarded, and successful save releases route and hard-reload protection', async ({
  page,
}) => {
  await page.getByRole('link', { name: 'Cài đặt dòng họ', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Nhắc lịch sự kiện', exact: true }).uncheck();
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(false);
  await page.evaluate(() => window.history.back());
  const dialog = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page).toHaveURL(/\/settings\/privacy$/);
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.locator('.privacy-save-badge')).toHaveText('Đã lưu');
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ),
  ).toBe(true);
  await page.getByRole('link', { name: 'Bảng điều khiển', exact: true }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(dialog).not.toBeVisible();
});

test('logout does not delete a session before confirmation, expiry never traps private draft', async ({
  page,
}) => {
  await editPrivacy(page);
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(dialog).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem('vietlineage.local.session.v1')),
  ).toBeTruthy();
  await dialog.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page).toHaveURL(/\/settings\/privacy$/);
  await page.evaluate(() => {
    sessionStorage.removeItem('vietlineage.local.session.v1');
    localStorage.removeItem('vietlineage.local.session.v1');
    window.dispatchEvent(new Event('vietlineage:local-auth-changed'));
  });
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cài đặt riêng tư', exact: true })).toHaveCount(0);
});

test('permission editor confirms switching people and filters without silently losing edits', async ({
  page,
}) => {
  await page.goto('/administration/permissions');
  const editor = page.locator('.admin-permission-editor');
  const role = editor.getByRole('combobox');
  await role.selectOption('treasurer');
  const selectedName = await editor.getByRole('heading').innerText();
  const otherPerson = page.locator('.admin-person-button[aria-pressed="false"]').first();
  await otherPerson.click();
  const dialog = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(role).toHaveValue('treasurer');
  await expect(editor.getByRole('heading')).toHaveText(selectedName);
  await page.getByRole('combobox', { name: 'Lọc nhiệm kỳ' }).selectOption('2020–2025');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page.getByRole('combobox', { name: 'Lọc nhiệm kỳ' })).toHaveValue('2025–2030');
  await otherPerson.click();
  await dialog.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(editor.getByRole('heading')).not.toHaveText(selectedName);
});

test('a pending permission save clears a stale leave prompt after success without navigating elsewhere', async ({
  page,
  context,
}) => {
  await page.goto('/administration/permissions');
  const editor = page.locator('.admin-permission-editor');
  await editor.getByRole('combobox').selectOption('treasurer');
  try {
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await editor.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(editor.getByRole('button', { name: 'Đang lưu…', exact: true })).toBeDisabled();
    await page.getByRole('link', { name: 'Thành viên gia phả', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Đang lưu thay đổi' })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
  await expect(page).toHaveURL(/\/administration\/permissions$/);
  await expect(editor.getByRole('combobox')).toHaveValue('treasurer');
  await page.getByRole('link', { name: 'Thành viên gia phả', exact: true }).click();
  await expect(page).toHaveURL(/\/members$/);
});

test('confirmed dirty logout ends the session and reaches Home with no second prompt', async ({
  page,
}) => {
  await editPrivacy(page);
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' })
    .getByRole('button', { name: 'Bỏ thay đổi', exact: true })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.home-page h1')).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem('vietlineage.local.session.v1')),
  ).toBeNull();
  await expect(page.locator('.unsaved-changes-dialog')).not.toBeVisible();
});
