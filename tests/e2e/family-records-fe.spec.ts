import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test('extended records show two unions with distinct mothers and locked tree scope', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first extended genealogy records');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page);
  await page.goto('/family-records');
  await expect(page.getByRole('heading', { name: 'Mỗi cuộc đời, một câu chuyện' })).toBeVisible();
  await expect(page.locator('.fr-union')).toHaveCount(2);
  await expect(
    page.getByRole('row', { name: 'Nguyễn Đình Bảo Nguyễn Đình Minh Võ Thị Hương' }),
  ).toBeVisible();
  await expect(
    page.getByRole('row', { name: 'Nguyễn Đình Hùng Nguyễn Đình Minh Trần Thị Lan' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Một cây được chia sẻ riêng/ })).toBeDisabled();
  await page.goto('/family-records?person=not-in-extended-records');
  await expect(
    page.getByRole('heading', { name: 'Chưa có hồ sơ mở rộng cho thành viên này' }),
  ).toBeVisible();
  await expect(page.locator('.fr-person-hero')).toHaveCount(0);
  await page.getByRole('button', { name: 'Chọn hồ sơ có sẵn trong cây này' }).click();
  await expect(page.locator('.fr-person-main h2')).toHaveText('Nguyễn Đình Minh');
  await page.getByRole('button', { name: /Tư liệu họ Trần · Công khai/ }).click();
  await expect(page.locator('.fr-person-main h2')).toHaveText('Trần Thị Lan');
  await expect(page.getByRole('button', { name: 'Bổ sung hôn phối', exact: true })).toHaveCount(0);
  await expect(page.locator('.fr-union')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('member event waits for different administrator approval and produces snapshots', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Desktop-first extended genealogy workflow');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page, 'member@example.test');
  await page.goto('/family-records?tab=timeline');
  await page.getByRole('button', { name: 'Thêm sự kiện', exact: true }).click();
  const proposal = page.getByRole('dialog', { name: 'Thêm sự kiện cuộc đời' });
  await proposal
    .getByLabel('Tiêu đề sự kiện *', { exact: true })
    .fill('Truyền lại sổ tay cho con cháu');
  await proposal.getByLabel('Độ chính xác thời điểm sự kiện', { exact: true }).selectOption('year');
  await proposal.getByLabel('Thời điểm sự kiện', { exact: true }).fill('2010');
  await proposal
    .getByLabel('Nội dung sự kiện *', { exact: true })
    .fill('Cột mốc lưu giữ sổ tay gia phả theo tư liệu gia đình minh họa.');
  await proposal.getByLabel('Nguồn đối chiếu *', { exact: true }).fill('Sổ tay giả định trang 30');
  await proposal
    .getByLabel('Lý do gửi đề xuất *', { exact: true })
    .fill('Bổ sung cột mốc để gia đình đối chiếu.');
  await proposal.getByRole('button', { name: 'Gửi đề xuất để duyệt' }).click();
  await expect(proposal).not.toBeVisible();
  await expect(
    page.getByText('Đang chờ quản trị viên khác đối chiếu. Bạn không thể tự duyệt.', {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Dòng thời gian' }).click();
  await expect(page.getByRole('heading', { name: 'Truyền lại sổ tay cho con cháu' })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await signInAccount(page);
  await page.goto('/family-records?tab=proposals');
  await page.getByRole('button', { name: 'Kiểm tra đề xuất', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Kiểm tra đề xuất' });
  await review
    .getByLabel('Nhận xét & căn cứ quyết định *', { exact: true })
    .fill('Đã đối chiếu sổ tay giả định và chấp thuận.');
  await review.getByRole('button', { name: 'Lưu kết quả kiểm tra' }).click();
  await expect(review).not.toBeVisible();
  await expect(page.getByText('Đã duyệt', { exact: true })).toBeVisible();
  await page.getByText('Xem ảnh chụp dữ liệu trước / sau', { exact: true }).click();
  await expect(page.getByText('1 → 2', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Dòng thời gian' }).click();
  await expect(page.getByRole('heading', { name: 'Truyền lại sổ tay cho con cháu' })).toBeVisible();
  const milestone = page
    .locator('.fr-timeline-item')
    .filter({ has: page.getByRole('heading', { name: 'Truyền lại sổ tay cho con cháu' }) });
  await expect(milestone.locator('.fr-timeline-date')).toContainText('Năm 2010');
  await expect(milestone.locator('.fr-timeline-date')).toContainText('Chỉ biết năm');
  await expect(milestone.locator('.fr-timeline-date')).not.toContainText('01/01');
});
