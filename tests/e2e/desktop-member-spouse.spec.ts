import { expect, test, type Page } from '@playwright/test';
import { signInAccount } from './auth-helpers';

test.skip(({ isMobile }) => isMobile, 'Desktop spouse workflow; mobile optimization is deferred.');

async function createUnrelatedMember(page: Page) {
  await page.goto('/members/new');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Lê Ngọc Tâm');
  await page.getByRole('combobox', { name: 'Giới tính *', exact: true }).selectOption('female');
  await page.getByLabel('Ngày sinh *', { exact: true }).fill('1991-02-03');
  await page.getByRole('combobox', { name: 'Đời thứ *', exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Lưu thành viên', exact: true }).click();
  await expect(page).toHaveURL(/\/members\/demo-[^/]+\?created=1$/);
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

async function submitSpouseProposal(page: Page, reason: string) {
  await page.getByLabel('Lý do chỉnh sửa *', { exact: true }).fill(reason);
  await page.getByRole('button', { name: 'Gửi đề xuất chỉnh sửa', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Hồ sơ hiện tại chưa thay đổi.' }),
  ).toBeVisible();
}

async function review(page: Page, reason: string, decision: 'approved' | 'rejected') {
  await signInAccount(page);
  await page.goto('/administration/approvals');
  const article = page.getByRole('article').filter({ hasText: reason });
  await article
    .getByRole('button', { name: decision === 'approved' ? 'Phê duyệt' : 'Từ chối', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: decision === 'approved' ? 'Xác nhận phê duyệt thay đổi' : 'Từ chối yêu cầu',
    exact: true,
  });
  if (decision === 'rejected')
    await dialog.getByRole('textbox').fill('Cần bổ sung nguồn đối chiếu quan hệ này.');
  await dialog.getByRole('checkbox').check();
  await dialog
    .getByRole('button', {
      name: decision === 'approved' ? 'Xác nhận phê duyệt' : 'Xác nhận từ chối',
      exact: true,
    })
    .click();
  await expect(dialog).not.toBeVisible();
}

async function persistedUpdates(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('vietlineage.demo.v1.member-state');
    return raw
      ? (JSON.parse(raw) as {
          updates: { id: string; spouseId?: string; generation: number }[];
          proposals: { status: string }[];
        })
      : null;
  });
}

test('desktop spouse search, draft and pending review apply reciprocal links without changing Đời', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAccount(page, 'contributor@example.test');
  const memberId = await createUnrelatedMember(page);
  await page.goto(`/members/${memberId}/edit`);
  const selector = page.getByRole('combobox', { name: 'Vợ hoặc chồng', exact: true });
  await selector.fill('vl-an');
  const spouseOptions = page.getByRole('listbox', { name: 'Chọn vợ hoặc chồng' });
  const spouseOption = spouseOptions.getByRole('option', { name: /Nguyễn Đình An/ });
  await expect(spouseOption).toBeVisible();
  const avatar = await spouseOption.locator('.avatar').boundingBox();
  expect(avatar).not.toBeNull();
  expect(Math.abs(avatar!.width - avatar!.height)).toBeLessThanOrEqual(1);
  const popup = await spouseOptions.boundingBox();
  expect(popup).not.toBeNull();
  expect(popup!.y).toBeGreaterThanOrEqual(0);
  expect(popup!.y + popup!.height).toBeLessThanOrEqual(1000);
  const anchor = await selector.boundingBox();
  if (anchor && 1000 - anchor.y - anchor.height < popup!.height + 8)
    expect(popup!.y + popup!.height).toBeLessThanOrEqual(anchor.y);
  for (const width of [1280, 1920, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect
      .poll(async () => {
        const bounds = await spouseOptions.boundingBox();
        return !!bounds && bounds.y >= 0 && bounds.y + bounds.height <= 1000;
      })
      .toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath('spouse-selector-1440.png') });
  await selector.press('ArrowDown');
  await selector.press('Enter');
  await expect(selector).toHaveValue('Nguyễn Đình An');
  await expect(page.getByRole('listbox', { name: 'Chọn vợ hoặc chồng' })).not.toBeVisible();
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await expect(selector).toHaveValue('Nguyễn Đình An');
  const reason = 'Đối chiếu hôn phối của hồ sơ mới trước khi áp dụng.';
  await submitSpouseProposal(page, reason);
  expect((await persistedUpdates(page))?.updates).toEqual([]);
  await review(page, reason, 'approved');
  await page.reload();
  const state = await persistedUpdates(page);
  expect(state?.updates.find((member) => member.id === memberId)).toMatchObject({
    spouseId: 'an',
    generation: 1,
  });
  expect(state?.updates.find((member) => member.id === 'an')).toMatchObject({
    spouseId: memberId,
    generation: 3,
  });
  await page.goto(`/members/${memberId}/edit`);
  await expect(selector).toHaveValue('Nguyễn Đình An');
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test('desktop unlink proposal removes both reciprocal spouse links but keeps parent-child links', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung/edit');
  await expect(page.getByRole('combobox', { name: 'Vợ hoặc chồng', exact: true })).toHaveValue(
    'Lê Thị Mai',
  );
  await page
    .getByRole('button', { name: 'Bỏ liên kết vợ hoặc chồng trong đề xuất', exact: true })
    .click();
  const reason = 'Đối chiếu và bỏ liên kết hôn phối trong dữ liệu thử nghiệm.';
  await submitSpouseProposal(page, reason);
  expect((await persistedUpdates(page))?.updates).toEqual([]);
  await review(page, reason, 'approved');
  const state = await persistedUpdates(page);
  expect(state?.updates.find((member) => member.id === 'hung')?.spouseId).toBeUndefined();
  expect(state?.updates.find((member) => member.id === 'mai')?.spouseId).toBeUndefined();
  await page.goto('/members/an/edit');
  await expect(page.getByRole('combobox', { name: 'Cha', exact: true })).toHaveValue('hung');
  await expect(page.getByRole('combobox', { name: 'Mẹ', exact: true })).toHaveValue('mai');
});

test('desktop rejected spouse replacement leaves the existing relationship intact', async ({
  page,
}) => {
  await signInAccount(page, 'contributor@example.test');
  const candidateId = await createUnrelatedMember(page);
  await page.goto('/members/hung/edit');
  const selector = page.getByRole('combobox', { name: 'Vợ hoặc chồng', exact: true });
  await selector.fill('le ngoc tam');
  await page
    .getByRole('listbox', { name: 'Chọn vợ hoặc chồng' })
    .getByRole('option', { name: /Lê Ngọc Tâm/ })
    .click();
  const reason = 'Đề xuất thay liên kết hôn phối cần được kiểm tra độc lập.';
  await submitSpouseProposal(page, reason);
  await review(page, reason, 'rejected');
  expect((await persistedUpdates(page))?.updates).toEqual([]);
  await page.goto('/members/hung/edit');
  await expect(selector).toHaveValue('Lê Thị Mai');
  await page.goto(`/members/${candidateId}/edit`);
  await expect(selector).toHaveValue('');
});

test('desktop legacy drafts preserve an existing spouse while an explicit empty draft restores unlink intent', async ({
  page,
}) => {
  await signInAccount(page, 'member@example.test');
  await page.goto('/members/hung/edit');
  const selector = page.getByRole('combobox', { name: 'Vợ hoặc chồng', exact: true });
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  // Simulate a browser draft saved before the spouse field was introduced, not an auth bypass.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(
      (value) => value.includes('member-draft:') && value.endsWith(':hung'),
    )!;
    const draft = JSON.parse(localStorage.getItem(key)!) as { spouseId?: string };
    delete draft.spouseId;
    localStorage.setItem(key, JSON.stringify(draft));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await expect(selector).toHaveValue('Lê Thị Mai');
  await page
    .getByRole('button', { name: 'Bỏ liên kết vợ hoặc chồng trong đề xuất', exact: true })
    .click();
  await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Khôi phục bản nháp', exact: true }).click();
  await expect(selector).toHaveValue('');
  await expect(
    page.getByRole('button', { name: 'Gửi đề xuất chỉnh sửa', exact: true }),
  ).toBeVisible();
});
