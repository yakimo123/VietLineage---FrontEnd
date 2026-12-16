import { expect, test } from '@playwright/test';
import { answer, go, paged, recording, serve, signIn } from '../support/stitch-replay';

test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'Intercepted API contracts only.');

test('owner sees only inactivity succession on the main page and old tab bookmarks', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /clans/3/inactivity-succession': answer(200, {
      clanId: 3,
      canManage: true,
      version: 0,
      ownerId: null,
      candidateId: null,
      inactiveDays: null,
      graceDays: null,
      status: 'NONE',
      lastActivityAt: null,
      warningAt: null,
      transferAfter: null,
      acceptedAt: null,
    }),
  });
  await signIn(page, rec);
  for (const path of ['/succession', '/succession?tab=designation']) {
    await go(page, path);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Kế nhiệm khi chủ dòng họ không hoạt động' }),
    ).toBeVisible();
    await expect(page.locator('.inactivity-succession-panel')).toBeVisible();
    await expect(page.getByText('Khôi phục quyền quản lý qua hội đồng')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Yêu cầu khôi phục quyền quản lý' })).toHaveCount(
      0,
    );
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Bàn giao trực tiếp trong Cài đặt dòng họ' }),
    ).toHaveAttribute('href', '/settings/privacy#transfer-ownership');
  }
  expect(
    traffic.calls.filter((call) =>
      /\/succession\/(?:requests|designation|notifications)/.test(call.path),
    ),
  ).toEqual([]);
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: info.outputPath(`succession-${width}.png`) });
  }
});

test('owner opens an existing case link without the old management page', async ({ page }) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /clans/3/succession/requests/77': answer(200, {
      id: 77,
      version: 5,
      revision: 1,
      clanId: 3,
      holderUserId: rec.meta.user.id,
      candidateUserId: 4,
      requesterUserId: 5,
      backupCandidate: false,
      status: 'OBJECTION_WINDOW',
      candidateAccepted: true,
      validConfirmations: 2,
      requiredConfirmations: 2,
      objectionDays: 7,
      windowEndsAt: '2026-12-20T05:00:00Z',
      authorityCurrent: true,
      triggerType: 'UNREACHABLE',
      description: 'Chủ họ không thể tiếp tục quản lý.',
      evidence: [],
      statements: [],
    }),
  });
  await signIn(page, rec);
  await go(page, '/succession?requestId=77&tab=designation');
  await expect(page.getByRole('heading', { name: 'Hồ sơ chuyển giao quyền' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Chi tiết hồ sơ chuyển giao #77' })).toBeVisible();
  await expect(page.getByText('Khôi phục quyền quản lý qua hội đồng')).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  expect(traffic.calls.some((call) => call.path === '/clans/3/succession/requests')).toBe(false);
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
