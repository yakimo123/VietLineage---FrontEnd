import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  technicalCodes,
  technicalWords,
  watchConsole,
} from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');

const currentCouncilTerm = {
  id: 71,
  clanId: 3,
  termName: 'Hội đồng gia tộc 2026–2028',
  termStartDate: '2026-01-01',
  termEndDate: '2028-12-31',
  status: 'CURRENT',
  description: 'Nhiệm kỳ đương nhiệm',
  appointments: [
    {
      id: 801,
      familyMemberId: 101,
      fullName: 'Nguyễn Đình Minh',
      userId: 21,
      position: 'CLAN_HEAD',
      customPositionTitle: null,
      startDate: '2026-01-01',
      endDate: null,
    },
    {
      id: 802,
      familyMemberId: 102,
      fullName: 'Nguyễn Đình Phúc',
      userId: 22,
      position: 'SECRETARY',
      customPositionTitle: null,
      startDate: '2026-01-01',
      endDate: null,
    },
  ],
};

test('succession tabs have their own layout before and after opening administration', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /clans/3/committee-terms': answer(200, [currentCouncilTerm]),
    'GET /clans/3/succession/requests': answer(200, paged([])),
  });
  await signIn(page, rec);
  await go(page, '/succession');
  const tabs = page.getByRole('tablist', { name: 'Khu vực kế nhiệm và chuyển giao dự phòng' });
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await expect(page.getByText('(01/01/2026 – 31/12/2028)', { exact: false })).toBeVisible();
  const current = tabs.getByRole('tab', { selected: true });
  const appearance = () =>
    current.evaluate((tab) => ({
      height: tab.getBoundingClientRect().height,
      border: getComputedStyle(tab).borderBottomColor,
    }));
  const before = await appearance();
  expect(before.height).toBeGreaterThanOrEqual(44);
  await go(page, '/administration/activity');
  await go(page, '/succession');
  expect(await appearance()).toEqual(before);
  await current.focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab', { selected: true })).toBeFocused();
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(tabs).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: info.outputPath(`succession-${width}.png`) });
  }
});

test('owner configures primary & backup designation and appoints initial branch head at 1280x720', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchConsole(page);
  const rec = recording('owner');
  let plan: Record<string, unknown> | null = null;
  let branchHeadUserId: number | null = null;
  let branchLeadershipVersion = 0;
  const appointedBodies: unknown[] = [];
  const configuredBodies: unknown[] = [];

  await serve(page, rec, {
    'GET /clans/3/committee-terms': answer(200, [currentCouncilTerm]),
    'GET /clans/3/events/responsible-candidates': answer(
      200,
      paged([
        { userId: 11, fullName: 'Nguyễn Đình Khôi' },
        { userId: 12, fullName: 'Nguyễn Đình Bảo' },
      ]),
    ),
    'GET /family-trees/3/branches': async (route) => {
      await route.fulfill({
        status: 200,
        json: envelope(
          200,
          paged([
            {
              id: 14,
              treeId: 3,
              version: 0,
              name: 'Chi cả',
              description: 'Nhánh trưởng tại quê gốc',
              rootMemberId: 1,
              parentBranchId: null,
              status: 'ACTIVE',
              headUserId: branchHeadUserId,
              leadershipVersion: branchLeadershipVersion,
            },
          ]),
        ),
      });
    },
    'GET /clans/3/succession/designation': async (route) => {
      if (!plan) {
        await route.fulfill({
          status: 404,
          json: envelope(404, null, 'RESOURCE_NOT_FOUND'),
        });
        return;
      }
      await route.fulfill({ status: 200, json: envelope(200, plan) });
    },
    'PUT /clans/3/succession/designation': async (route, call) => {
      configuredBodies.push(call.body);
      const body = call.body as {
        expectedVersion: number;
        primaryUserId: number;
        backupUserId?: number;
      };
      plan = {
        id: 55,
        version: body.expectedVersion + 1,
        revision: 1,
        clanId: 3,
        branchId: null,
        holderUserId: rec.meta.user.id,
        primaryUserId: body.primaryUserId,
        backupUserId: body.backupUserId ?? null,
        primaryAccepted: false,
        backupAccepted: false,
        revoked: false,
        requiredConfirmations: 2,
        objectionDays: 14,
      };
      await route.fulfill({ status: 200, json: envelope(200, plan) });
    },
    'PUT /clans/3/succession/branch-heads/14': async (route, call) => {
      appointedBodies.push(call.body);
      const body = call.body as { expectedVersion: number; candidateUserId: number };
      branchHeadUserId = body.candidateUserId;
      branchLeadershipVersion = body.expectedVersion + 1;
      await route.fulfill({ status: 204, body: '' });
    },
    'GET /clans/3/succession/requests': answer(200, paged([])),
    'GET /clans/3/succession/notifications': answer(200, paged([])),
  });

  await signIn(page, rec);
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('button', { name: 'Quản lý', exact: true })
    .click();
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Kế nhiệm dòng họ' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Kế nhiệm khi chủ dòng họ không hoạt động' }),
  ).toBeVisible();
  await expect(page.getByText('Hội đồng nhiệm kỳ đương nhiệm')).toBeVisible();
  await expect(page.getByText('Điều kiện mở thời hạn chờ')).toBeVisible();
  await expect(page.getByText('Thời hạn phản đối bắt buộc')).toHaveCount(0);
  await expect(page.getByText('Chi đang hoạt động')).toHaveCount(0);
  await expect(
    page.getByText(/Hội đồng đương nhiệm chưa đủ 2 thành viên liên kết tài khoản/),
  ).toHaveCount(0);

  await page.getByRole('tab', { name: 'Chỉ định kế nhiệm' }).click();
  await expect(page.getByText('Nhập mã tài khoản thành viên')).toHaveCount(0);
  await page.getByRole('button', { name: 'Yêu cầu khôi phục quyền quản lý', exact: true }).click();
  const createDialog = page.getByRole('dialog', {
    name: 'Yêu cầu khôi phục quyền quản lý',
  });
  await expect(createDialog.getByText('Nhập mã tài khoản thành viên')).toHaveCount(0);
  await page.screenshot({
    animations: 'disabled',
    path: 'test-results/succession-dialog-1280.png',
  });
  await createDialog.getByRole('button', { name: 'Đóng hộp thoại' }).click();

  await page.getByLabel('Người kế nhiệm chính (bắt buộc)').selectOption('11');
  await page.getByLabel('Người kế nhiệm dự phòng (không bắt buộc)').selectOption('12');
  await page.getByRole('button', { name: 'Lưu chỉ định kế nhiệm' }).click();

  expect(configuredBodies).toEqual([
    {
      expectedVersion: 0,
      primaryUserId: 11,
      backupUserId: 12,
    },
  ]);
  await expect(page.getByText('Đã lưu chỉ định kế nhiệm (đợt #1).')).toBeVisible();
  await expect(page.locator('strong', { hasText: 'Nguyễn Đình Khôi' })).toBeVisible();
  await expect(page.locator('strong', { hasText: 'Nguyễn Đình Bảo' })).toBeVisible();

  await page.getByRole('tab', { name: /Chức danh các chi/ }).click();
  await expect(page.getByRole('heading', { name: 'Chi cả' })).toBeVisible();
  await page.getByRole('button', { name: 'Bổ nhiệm chức danh' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bổ nhiệm chức danh đứng đầu: Chi cả' });
  await dialog.getByLabel('Thành viên nhận chức danh đứng đầu chi').selectOption('12');
  await dialog.getByRole('button', { name: 'Xác nhận bổ nhiệm' }).click();

  expect(appointedBodies).toEqual([{ expectedVersion: 0, candidateUserId: 12 }]);
  await expect(
    page.getByText('Đã bổ nhiệm người giữ chức danh đứng đầu cho Chi cả.'),
  ).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const visibleCopy = await page.locator('main').innerText();
  expect(visibleCopy).not.toMatch(technicalWords);
  expect(visibleCopy).not.toMatch(technicalCodes);
  expect(errors).toEqual([]);
});

for (const path of ['/branches', '/succession']) {
  test(`member cannot open owner page ${path}, even with a forged administrator role`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const rec = recording('member');
    const traffic = await serve(
      page,
      rec,
      { 'GET /family-trees/3/branches': answer(200, paged([])) },
      { role: 'CLAN_ADMINISTRATOR' },
    );
    await signIn(page, rec);
    const sidebar = page.locator('aside.desktop-sidebar');
    await expect(
      sidebar.getByRole('link', { name: 'Quản lý chi', exact: true, includeHidden: true }),
    ).toHaveCount(0);
    await expect(
      sidebar.getByRole('link', { name: 'Kế nhiệm dòng họ', exact: true, includeHidden: true }),
    ).toHaveCount(0);
    await go(page, path);
    if (path === '/branches') {
      await expect(
        page.getByText('Bạn chưa được cấp quyền chỉnh sửa chi trong cây này.'),
      ).toBeVisible();
      expect(traffic.writes).toEqual([]);
      return;
    }
    await expect(page.getByText('Trang dành cho chủ dòng họ', { exact: true })).toBeVisible();
    expect(traffic.calls.filter((call) => /\/succession(?:\/|$)/.test(call.path))).toEqual([]);
    expect(traffic.writes).toEqual([]);
  });
}

test('member has no succession shortcuts or succession reads in settings and notifications', async ({
  page,
}) => {
  const rec = recording('member');
  await page.setViewportSize({ width: 1280, height: 720 });
  const traffic = await serve(page, rec, {
    'GET /notifications/inbox': answer(200, { ...paged([]), unreadCount: 0 }),
  });
  await signIn(page, rec);
  for (const path of ['/settings/privacy', '/notifications']) {
    await go(page, path);
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.locator('main a[href^="/succession"]')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Thông báo kế nhiệm/ })).toHaveCount(0);
  }
  expect(traffic.calls.filter((call) => /\/succession(?:\/|$)/.test(call.path))).toEqual([]);
});
