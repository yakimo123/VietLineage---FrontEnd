import { expect, test, type Locator, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop display audit.');
  await page.setViewportSize({ width: 1280, height: 960 });
  await signInAccount(page);
});

async function expectContentFits(locator: Locator) {
  const bounds = await locator.evaluate((element) => ({
    content: element.scrollWidth,
    available: element.clientWidth,
  }));
  expect(bounds.content).toBeLessThanOrEqual(bounds.available + 1);
}

async function expectPageFits(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
}

test('desktop heritage keeps long album names and metadata inside the card and dialog', async ({
  page,
}) => {
  await page.goto('/heritage');
  await expect(page.getByRole('status')).toHaveCount(0);
  const title = 'TưLiệuGiaTộc'.repeat(10).slice(0, 120);
  await page
    .getByRole('button', { name: 'Sửa thông tin Khoảnh khắc dâng lễ', exact: true })
    .click();
  const editor = page.getByRole('dialog', { name: 'Thông tin tư liệu', exact: true });
  await editor.getByLabel('Tiêu đề *', { exact: true }).fill(title);
  await editor
    .getByRole('textbox', { name: 'Mô tả', exact: true })
    .fill('KỷNiệmDòngHọ'.repeat(100));
  await editor.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
  await expect(editor).not.toBeVisible();
  await page.getByRole('button', { name: `Xem ảnh ${title}`, exact: true }).click();
  const viewer = page.getByRole('dialog', { name: `Xem ảnh ${title}`, exact: true });
  await page.screenshot({
    path: test.info().outputPath('heritage-long-caption-1280.png'),
    animations: 'disabled',
  });
  await expectContentFits(viewer.locator('.heritage-dialog-caption'));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tạo album', exact: true }).click();
  const album = 'TưLiệuTruyềnThống'.repeat(5).slice(0, 80);
  const albumEditor = page.getByRole('dialog', { name: 'Tạo album mới', exact: true });
  await albumEditor.getByLabel('Tên album', { exact: true }).fill(album);
  await albumEditor.getByRole('button', { name: 'Tạo album', exact: true }).click();
  await expect(albumEditor).not.toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('heritage-long-album-1280.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await expectContentFits(page.locator('.heritage-section-heading'));
  await expectPageFits(page);
});

test('desktop event detail and calendar contain valid long titles, locations and descriptions', async ({
  page,
}) => {
  await page.goto('/events/new');
  const title = 'LễTưởngNiệmGiaTộc'.repeat(8).slice(0, 120);
  await page.getByLabel('Tên sự kiện *', { exact: true }).fill(title);
  await page
    .getByLabel('Tên địa điểm *', { exact: true })
    .fill('NhàThờDòngHọ'.repeat(16).slice(0, 190));
  await page.getByLabel('Địa chỉ chi tiết', { exact: true }).fill('ĐịaChỉTổChức'.repeat(20));
  await page
    .getByLabel('Đơn vị tổ chức *', { exact: true })
    .fill('BanLiênLạcGiaTộc'.repeat(9).slice(0, 140));
  await page.getByLabel('Mô tả sự kiện', { exact: true }).fill('KỷNiệmCộiNguồn'.repeat(100));
  // Keep the new event within the calendar's seeded October, independently of host date.
  await page.getByLabel('Ngày bắt đầu *', { exact: true }).fill('2026-10-28');
  await page.getByLabel('Ngày kết thúc *', { exact: true }).fill('2026-10-28');
  await page.getByRole('button', { name: 'Tạo sự kiện', exact: true }).click();
  await expect(page).toHaveURL(/\/events\/event-[^/]+$/);
  await page.screenshot({
    path: test.info().outputPath('event-long-detail-1280.png'),
    fullPage: true,
    animations: 'disabled',
  });
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    await expectContentFits(page.locator('.event-detail-hero-body'));
    await expectContentFits(page.locator('.event-description'));
    await expectContentFits(page.locator('.event-location-card'));
    await expectContentFits(page.locator('.event-organizer-card'));
    await expectPageFits(page);
  }
  await page.setViewportSize({ width: 1280, height: 960 });
  await page.goto('/events');
  const card = page.locator('.event-card').filter({ hasText: title });
  await expect(card).toBeVisible();
  await expectContentFits(card);
  await expectPageFits(page);
});

test('desktop event photo dialog keeps keyboard focus and restores its opener for both close paths', async ({
  page,
}) => {
  await page.goto('/events/gio-to-2026');
  const opener = page.getByRole('button', { name: 'Xem ảnh Nghi thức dâng lễ', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Nghi thức dâng lễ', exact: true });
  const close = dialog.getByRole('button', { name: 'Đóng ảnh sự kiện', exact: true });
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await close.click();
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
  await opener.click();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(opener).toBeFocused();
});

test('desktop member profile and both collection views contain long content and retain the saved portrait', async ({
  page,
}) => {
  await page.goto('/members/new');
  const name = 'NguyễnĐìnhThànhViên'.repeat(5).slice(0, 95);
  await page.getByLabel('Họ và tên *', { exact: true }).fill(name);
  await page.getByLabel('Ngày sinh *', { exact: true }).fill('2000-01-01');
  await page
    .getByLabel('Quê quán', { exact: true })
    .fill('ĐịaDanhGiaĐình'.repeat(10).slice(0, 145));
  await page
    .getByLabel('Nghề nghiệp', { exact: true })
    .fill('NghềNghiệpGiaĐình'.repeat(6).slice(0, 95));
  await page.getByLabel('Đôi nét về thành viên', { exact: true }).fill('KỷNiệmGiaĐình'.repeat(100));
  await page
    .getByLabel('Chọn ảnh đại diện thành viên', { exact: true })
    .setInputFiles('public/assets/stitch-logo.png');
  await expect(page.locator('.member-portrait-upload img')).toBeVisible();
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-[^/?]+\?created=1$/);
  await page.screenshot({
    path: test.info().outputPath('member-long-profile-1280.png'),
    fullPage: true,
    animations: 'disabled',
  });
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 960 });
    await expectContentFits(page.locator('.member-profile-title'));
    await expectContentFits(page.locator('.member-biography'));
    await expectPageFits(page);
  }
  await page.setViewportSize({ width: 1280, height: 960 });
  await page.goto('/members');
  await page.getByRole('textbox', { name: 'Tìm thành viên', exact: true }).fill(name);
  await expect(page.locator('.members-table-person img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Hiển thị dạng lưới', exact: true }).click();
  const card = page.locator('.member-card');
  await expect(card.locator('img')).toHaveCount(1);
  await page.screenshot({
    path: test.info().outputPath('member-long-card-1280.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await expectContentFits(card);
  await expectPageFits(page);
});

test('desktop heritage form errors point to the input and dialog keyboard controls stay contained', async ({
  page,
}) => {
  await page.goto('/heritage');
  await page
    .getByRole('button', { name: 'Sửa thông tin Khoảnh khắc dâng lễ', exact: true })
    .click();
  const editor = page.getByRole('dialog', { name: 'Thông tin tư liệu', exact: true });
  const title = editor.getByRole('textbox', { name: 'Tiêu đề *', exact: true });
  await title.fill(' ');
  await editor.getByRole('button', { name: 'Lưu thông tin', exact: true }).click();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(title).toHaveAttribute('aria-describedby', 'heritage-metadata-error');
  await expect(title).toBeFocused();
  await expect(editor.getByRole('alert')).toContainText('Tiêu đề cần ít nhất 2 ký tự');
  const close = editor.getByRole('button', { name: 'Đóng sửa tư liệu', exact: true });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(editor.getByRole('button', { name: 'Lưu thông tin', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor).not.toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Sửa thông tin Khoảnh khắc dâng lễ', exact: true }),
  ).toBeFocused();
});
