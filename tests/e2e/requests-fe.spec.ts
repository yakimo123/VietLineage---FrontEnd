import { expect, test } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Desktop-first member requests');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a member reports someone else without edit rights and can withdraw their own pending report', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/requests?memberId=minh');
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Gửi phản ánh hồ sơ' });
  await expect(dialog.getByLabel('Hồ sơ cần đối chiếu')).toHaveValue('minh');
  await dialog
    .getByLabel('Thông tin cần kiểm tra')
    .fill('Cần đối chiếu năm sinh với phả ký gia đình, trang 12.');
  await dialog
    .getByLabel('Nội dung bạn đề nghị')
    .fill('Đề nghị kiểm tra lại bản ghi năm sinh 1938.');
  await dialog.getByLabel('Tham chiếu tư liệu').fill('Phả ký gia đình, trang 12');
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.requests-report')).toContainText('Nguyễn Đình Minh');
  await expect(page.locator('.requests-report')).toContainText('Chờ xem xét');
  await page.reload();
  await page.getByRole('button', { name: 'Rút phản ánh', exact: true }).click();
  const withdraw = page.getByRole('dialog', { name: 'Rút phản ánh', exact: true });
  await withdraw.getByRole('checkbox').check();
  await withdraw.getByRole('button', { name: 'Xác nhận rút phản ánh' }).click();
  await expect(page.locator('.requests-report')).toContainText('Đã rút phản ánh');
  await page.getByText('Lịch sử xử lý (2)', { exact: false }).click();
  await expect(page.locator('.requests-history')).toContainText('hồ sơ gia phả chưa thay đổi');
  await expect(page.getByRole('button', { name: 'Hàng đợi quản trị' })).toHaveCount(0);
});

test('member sees only their own structured proposals, including review results and before/after', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const base = {
      fullName: 'Nguyễn Đình Hùng',
      gender: 'male',
      birthDate: '1965-02-15',
      generation: 2,
      hometown: 'Đà Nẵng',
      occupation: 'Kỹ sư xây dựng',
      biography: 'Hồ sơ hư cấu',
      fatherId: 'minh',
      motherId: 'lan',
      spouseId: 'mai',
    };
    localStorage.setItem(
      'vietlineage.demo.v1.member-state',
      JSON.stringify({
        updates: [],
        proposals: [
          {
            id: 'own-report',
            memberId: 'hung',
            memberName: 'Nguyễn Đình Hùng',
            before: base,
            input: { ...base, occupation: 'Kỹ sư đã nghỉ hưu' },
            reason: 'Đối chiếu thông tin nghề nghiệp.',
            submittedBy: { id: 'local-member', fullName: 'Nguyễn Đình Hùng' },
            submittedAt: '2026-10-17T08:00:00.000Z',
            status: 'rejected',
            reviewedBy: { id: 'local-admin', fullName: 'Nguyễn Đình An' },
            reviewedAt: '2026-10-17T09:00:00.000Z',
            reviewNote: 'Cần bổ sung thời điểm nghỉ hưu.',
          },
          {
            id: 'foreign-report',
            memberId: 'an',
            memberName: 'Tên không được lộ cho người khác',
            before: base,
            input: base,
            reason: 'Đề xuất riêng của tài khoản khác.',
            submittedBy: { id: 'someone-else', fullName: 'Tài khoản khác' },
            submittedAt: '2026-10-17T08:00:00.000Z',
            status: 'pending',
          },
        ],
      }),
    );
  });
  await signInAccount(page, 'member@example.test');
  await page.goto('/requests');
  await page.getByRole('button', { name: 'Đề xuất chỉnh sửa', exact: true }).click();
  await expect(page.locator('.requests-report')).toHaveCount(1);
  await expect(page.locator('.requests-report')).toContainText('Cần bổ sung thời điểm nghỉ hưu.');
  await expect(page.getByText('Tên không được lộ cho người khác')).toHaveCount(0);
  await page.getByText('Đối chiếu trước và sau (1 mục)').click();
  await expect(page.locator('.requests-proposal-diff')).toContainText('Kỹ sư đã nghỉ hưu');
});

test('clan admin reviews a member report with a reason, preserving the profile', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'vietlineage.demo.v1.corrections:clan:nguyen-dinh',
      JSON.stringify({
        version: 1,
        clanId: 'nguyen-dinh',
        revision: 1,
        reports: [
          {
            id: 'PA-test',
            clanId: 'nguyen-dinh',
            version: 1,
            memberId: 'minh',
            memberName: 'Nguyễn Đình Minh',
            reason: 'Cần kiểm tra lại năm sinh theo phả ký gia đình.',
            proposedText: 'Có bản ghi năm sinh 1938.',
            evidenceReference: 'Phả ký gia đình, trang 12',
            status: 'pending',
            submittedBy: { id: 'local-member', fullName: 'Nguyễn Đình Hùng' },
            submittedAt: '2026-10-17T08:00:00.000Z',
          },
        ],
        history: [
          {
            id: 'audit-create',
            reportId: 'PA-test',
            action: 'created',
            actor: { id: 'local-member', fullName: 'Nguyễn Đình Hùng' },
            at: '2026-10-17T08:00:00.000Z',
            note: 'Đã gửi phản ánh; hồ sơ gia phả chưa thay đổi.',
          },
        ],
      }),
    );
  });
  await signInAccount(page);
  await page.goto('/requests');
  await page.getByRole('button', { name: 'Hàng đợi quản trị', exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp nhận xử lý', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Tiếp nhận xử lý phản ánh' });
  await dialog
    .getByLabel('Lý do / hướng xử lý')
    .fill('Đã tiếp nhận. Cần lập đề xuất có cấu trúc để đối chiếu ngày sinh.');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Lưu kết quả xử lý' }).click();
  await expect(page.locator('.requests-report')).toContainText('Đã tiếp nhận xử lý');
  await expect(page.locator('.requests-report')).toContainText(
    'không đồng nghĩa hồ sơ gia phả đã được sửa',
  );
  const stored = await page.evaluate(() =>
    localStorage.getItem('vietlineage.demo.v1.member-state'),
  );
  expect(stored).toBeNull();
});
