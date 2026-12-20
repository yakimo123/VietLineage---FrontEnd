import { expect, test } from '@playwright/test';
import { answer, envelope, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixtures');
test.use({ viewport: { width: 1280, height: 720 } });

for (const manager of [true, false]) {
  test(`${manager ? 'manager' : 'member'} gets only the permitted writing surfaces`, async ({
    page,
  }) => {
    const rec = recording('member');
    const clan = (rec.reads['/clans/3']!.body as { data: Record<string, unknown> }).data;
    const site = (recording('owner').reads['/clans/3/website']!.body as { data: unknown }).data;
    await serve(page, rec, {
      'GET /clans/3/website': answer(200, site),
      'GET /clans/3/website/posts': answer(200, paged([], 10)),
      'GET /clans/3': (route) =>
        route.fulfill({
          json: envelope(200, {
            ...clan,
            canManageMemberProfiles: manager,
            canManageEvents: manager,
            canManagePosts: manager,
          }),
        }),
    });
    await signIn(page, rec);
    await expect(
      page
        .locator('aside.desktop-sidebar')
        .getByText(manager ? 'Quản lý dòng họ' : 'Thành viên dòng họ', { exact: true }),
    ).toBeVisible();
    await go(page, '/members/new');
    await expect(page.getByText('Chủ dòng họ thêm người mới', { exact: true })).toBeVisible();
    await page
      .locator('aside.desktop-sidebar')
      .getByRole('button', { name: 'Website dòng họ', exact: true })
      .click();
    if (manager) {
      await expect(page.getByRole('link', { name: 'Quản lý bài viết', exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole('link', { name: 'Quản lý bài viết', exact: true })).toHaveCount(
        0,
      );
    }
    await go(page, '/events/new');
    if (manager) {
      await expect(
        page.getByText('Bạn chưa có quyền quản lý sự kiện này', { exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: 'Quản lý địa điểm', exact: true }),
      ).toBeDisabled();
    } else {
      await expect(
        page.getByText('Bạn chưa có quyền quản lý sự kiện này', { exact: true }),
      ).toBeVisible();
    }
    if (manager) {
      await go(page, '/tree');
      await expect(
        page
          .locator('aside.desktop-sidebar')
          .getByRole('link', { name: 'Thêm thành viên', exact: true }),
      ).toHaveCount(0);
      await go(page, '/members');
      await expect(
        page.getByText('Chủ dòng họ thêm người mới. Bạn có thể sửa hồ sơ đã có.'),
      ).toBeVisible();
      await go(page, '/website/edit');
      await expect(
        page.getByRole('heading', { name: 'Quản lý bài viết', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Xem thử giao diện', exact: true }),
      ).toHaveCount(0);
      await page.getByRole('button', { name: 'Viết bài mới', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Chọn ảnh bìa', exact: true })).toBeDisabled();
    }
    await go(page, '/administration/permissions');
    await expect(page.getByText('Khu vực dành cho chủ dòng họ', { exact: true })).toBeVisible();
    await expect(page.getByText('đang là thành viên')).toHaveCount(0);
  });
}
