import { expect, test, type Locator } from '@playwright/test';
import {
  answer,
  envelope,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  slowWrites,
  watchButton,
  watchConsole,
  type Handler,
} from '../support/stitch-replay';
import { websiteThemes } from '../support/website-themes';

/**
 * Server mode keeps the Stitch screens: same sidebar, URLs and layouts, filled from the clan API.
 * Reads are replayed from responses recorded on a local H2 backend seeded with fictional people
 * (tests/support/seed-backend-*.mjs), so this suite needs no running backend and no credentials.
 * It checks the FE contract only; live behaviour stays covered by the *-live specs.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Isolated API-mode contract tests replayed from recorded fixtures, not live backend evidence.',
);

const sharedScreens = [
  '/dashboard',
  '/trees',
  '/tree',
  '/members',
  '/members/9',
  '/relationships',
  '/family-records?member=9',
  '/family-records?member=9&tab=timeline',
  '/family-records?member=9&tab=sources',
  '/family-records?member=9&tab=changes',
  '/family-records?member=9&tab=privacy',
  '/events',
  '/events/1',
  '/heritage',
  '/restoration',
  '/notifications',
  '/requests',
  '/requests?tab=proposals',
  '/donations',
  '/subscription',
  '/website',
  '/settings/privacy',
  '/account',
];
const ownerScreens = [
  ...sharedScreens,
  '/branches',
  '/members/9/edit',
  '/members/new',
  '/family-records?member=9&tab=duplicates',
  '/events/1/edit',
  '/events/new',
  '/requests?tab=queue',
  '/administration',
  '/administration/permissions',
  '/administration/approvals',
  '/administration/activity',
  '/administration/public-page',
];

/**
 * The recordings predate the subscription module (BE a87a395); its reads are answered with the
 * same shapes that BE returned on the Docker stack (free tier, one sandbox plan, no orders).
 */
function subscriptionReads(owner: boolean) {
  const free = {
    clanId: 3,
    planCode: 'FREE',
    startsAt: null,
    endsAt: null,
    maxTrees: 100,
    maxMembers: 100000,
  };
  return {
    'GET /subscriptions': answer(200, [
      {
        id: 1,
        code: 'SANDBOX_30D',
        name: 'Gói 30 ngày',
        description: 'Gói thử nghiệm cho dòng họ.',
        price: 12000,
        currency: 'VND',
        durationDays: 30,
        maxTrees: 200,
        maxMembers: 200000,
        version: 0,
      },
    ]),
    'GET /clans/3/subscription': answer(200, free),
    'GET /clans/3/subscription/usage': owner
      ? answer(200, {
          subscription: free,
          treeCount: 2,
          memberCount: 12,
          treesExceeded: false,
          membersExceeded: false,
        })
      : answer(403, null, 'ACCESS_DENIED'),
    'GET /me/subscription-orders': answer(200, paged([])),
    // The page also lists the clan's own orders; the BE lets any reader see them.
    'GET /clans/3/subscription-orders': answer(200, paged([])),
    // Restoration-only packages (BE 3423481) are created by the platform admin: none on sale yet.
    'GET /restoration-packages': answer(200, []),
  };
}

/**
 * The requests page asks every reader for the clan's report queue and shows it only when the
 * server answers (158a594); the BE refuses a plain member with REPORT_REVIEW_FORBIDDEN.
 */
const memberQueueRefusal = {
  'GET /clans/3/reports': answer(403, null, 'REPORT_REVIEW_FORBIDDEN'),
};

/** The recordings also predate the media library (BE 9faa078): it answers as an empty library. */
const libraryReads = { 'GET /clans/3/media-albums': answer(200, paged([])) };
/** Phục hồi ảnh AI is the owner's: a clan without a paid period has no slots; others are refused. */
function restorationReads(owner: boolean): Record<string, Handler> {
  return owner
    ? {
        'GET /clans/3/restoration-usage': answer(200, {
          periodId: null,
          limit: 0,
          consumed: 0,
          reserved: 0,
          remaining: 0,
          startsAt: null,
          endsAt: null,
        }),
        'GET /clans/3/restoration-requests': answer(200, paged([])),
      }
    : { 'GET /clans/3/restoration-usage': answer(403, null, 'RESTORATION_ACCESS_DENIED') };
}

test('owner previews ancestors and website, then sees the real term form without writing', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    ...subscriptionReads(true),
    'GET /website-themes': answer(200, paged(websiteThemes, 50)),
  });
  const problems = watchConsole(page);
  await signIn(page, rec);

  await go(page, '/tree?focus=9');
  await page.getByRole('button', { name: 'Thêm tổ tiên', exact: true }).click();
  const ancestor = page.getByRole('dialog', { name: 'Thêm tổ tiên' });
  await expect(ancestor).toContainText('Đang hoàn thiện');
  await ancestor.getByLabel('Họ và tên tổ tiên').fill('Nguyễn Thị Mẫu');
  await ancestor.getByLabel('Quan hệ với người đang chọn').selectOption('Mẹ');
  await expect(ancestor.locator('.api-ancestor-example')).toContainText('Nguyễn Thị Mẫu');
  await expect(ancestor.locator('.api-ancestor-example')).toContainText('Mẹ của');
  await expect(ancestor.getByRole('link', { name: 'Liên kết cha/mẹ đã có' })).toHaveAttribute(
    'href',
    '/members/9/edit?section=relations&from=tree',
  );
  await ancestor.screenshot({ path: testInfo.outputPath('ancestor-preview.png') });
  await ancestor.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await expect(ancestor).toHaveCount(0);

  await go(page, '/administration/public-page');
  // Theme drawings and the font are local files; the card of each theme already loads them.
  const themeAssets = new Map<string, number>();
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith('/assets/website-themes/'))
      themeAssets.set(pathname, response.status());
  });
  await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
  const appearance = page.getByRole('dialog', { name: 'Xem thử giao diện website' });
  const themes = appearance.getByRole('group', { name: 'Mẫu giao diện' });
  // The server's five themes plus the interactive Cổ trang preview; the page uses DEFAULT now.
  await expect(themes.getByRole('radio')).toHaveCount(6);
  await expect(themes.getByRole('radio', { name: /Mặc định/ })).toBeChecked();
  await themes.getByText('Xanh thanh nhã', { exact: true }).click();
  await expect(themes.getByRole('radio', { name: /Xanh thanh nhã/ })).toBeChecked();
  await expect(themes.locator('label.is-selected')).toHaveCount(1);
  await expect(themes.locator('label.is-selected')).toContainText('Xanh thanh nhã');
  // Logo, cover, map and tree tried in the preview alone were never saved, so they are gone (Duy).
  await expect(appearance.getByText(/Thử ghép logo/)).toHaveCount(0);
  await expect(appearance.locator('input[type="file"]')).toHaveCount(0);
  await expect(appearance.locator('.api-site-appearance-layout .api-site-preview-hero')).toHaveCSS(
    'background-color',
    'rgb(220, 233, 216)',
  );
  await appearance.screenshot({ path: testInfo.outputPath('website-appearance-preview.png') });

  await themes.getByText('Rồng phượng', { exact: true }).click();
  await expect(themes.getByRole('radio', { name: /Rồng phượng/ })).toBeChecked();
  await expect(themes.locator('label.is-selected')).toHaveCount(1);
  await expect(themes.locator('label.is-selected')).toContainText('Rồng phượng');
  const hero = appearance.locator('.api-site-appearance-layout .api-site-preview-hero');
  await expect(hero).toHaveCSS('background-color', 'rgb(154, 32, 21)');
  // The scroll plaque holds the page title as text (not a picture), in the bundled script font.
  await expect(hero.locator('h3')).toHaveText('Họ Lê Đình — Tiên Điền');
  await expect(hero.locator('h3')).toHaveCSS('font-family', /^"?Dancing Script"?,/);
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter((font) => font.family.replaceAll('"', '') === 'Dancing Script')
          .map((font) => font.status),
      ),
    )
    .toEqual(['loaded']);
  await expect
    .poll(() => Object.fromEntries(themeAssets))
    .toEqual({
      '/assets/website-themes/fonts/dancing-script.ttf': 200,
      '/assets/website-themes/rong-phuong/cuon-thu.svg': 200,
      '/assets/website-themes/rong-phuong/hoi-van.svg': 200,
      '/assets/website-themes/rong-phuong/rong.webp': 200,
      '/assets/website-themes/rong-may/cuon-thu-do.svg': 200,
      '/assets/website-themes/rong-may/rong-xanh.webp': 200,
      '/assets/website-themes/rong-may/rong-do.webp': 200,
      '/assets/website-themes/rong-may/rong-tron.webp': 200,
      '/assets/website-themes/co-trang/canh-dao.webp': 200,
      '/assets/website-themes/co-trang/den-long.webp': 200,
      '/assets/website-themes/co-trang/gam.svg': 200,
      '/assets/website-themes/co-trang/goc-cham.webp': 200,
      '/assets/website-themes/co-trang/hoa-roi.svg': 200,
      '/assets/website-themes/co-trang/kim-long.webp': 200,
      '/assets/website-themes/co-trang/long-phung.webp': 200,
      '/assets/website-themes/co-trang/luong-long.webp': 200,
      '/assets/website-themes/co-trang/mai-dinh.webp': 200,
      '/assets/website-themes/co-trang/may-son.webp': 200,
      '/assets/website-themes/co-trang/nen-son-mai.webp': 200,
      '/assets/website-themes/co-trang/ngoc-boi.webp': 200,
      '/assets/website-themes/co-trang/quat.webp': 200,
      '/assets/website-themes/co-trang/song-long-phai.webp': 200,
      '/assets/website-themes/co-trang/song-long-trai.webp': 200,
      '/assets/website-themes/shared/banyan-engraving.png': 200,
    });
  await appearance.screenshot({ path: testInfo.outputPath('website-appearance-rong-phuong.png') });

  await themes.getByText('Rồng mây rực rỡ', { exact: true }).click();
  await expect(themes.getByRole('radio', { name: /Rồng mây rực rỡ/ })).toBeChecked();
  await expect(themes.locator('label.is-selected')).toHaveCount(1);
  await expect(themes.locator('label.is-selected')).toContainText('Rồng mây rực rỡ');
  // The large preview follows: cream page, gold title on the red plaque, pill menu buttons.
  await expect(appearance.locator('.api-site-appearance-layout .api-site-preview')).toHaveCSS(
    'background-color',
    'rgb(255, 246, 223)',
  );
  await expect(hero.locator('h3')).toHaveText('Họ Lê Đình — Tiên Điền');
  await expect(hero.locator('h3')).toHaveCSS('color', 'rgb(255, 230, 128)');
  await expect(
    appearance.locator('.api-site-appearance-layout .api-site-preview-menu > span').first(),
  ).toHaveCSS('border-top-left-radius', '999px');
  await appearance.screenshot({ path: testInfo.outputPath('website-appearance-rong-may.png') });
  await appearance.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await expect(appearance).toHaveCount(0);

  await go(page, '/administration/permissions');
  await page.getByRole('tab', { name: 'Nhiệm kỳ & chức vụ', exact: true }).click();
  const term = page.getByRole('heading', { name: 'Nhiệm kỳ & chức vụ', exact: true });
  await expect(term).toBeVisible();
  await expect(page.getByText('Chưa có nhiệm kỳ nào được ghi nhận.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo nhiệm kỳ', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tạo nhiệm kỳ', exact: true }).click();
  const termDialog = page.getByRole('dialog', { name: 'Tạo nhiệm kỳ', exact: true });
  await expect(termDialog.getByRole('button', { name: 'Lưu nhiệm kỳ' })).toBeDisabled();
  await termDialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(termDialog).toHaveCount(0);

  await go(page, '/family-records?member=9');
  await expect(page.getByRole('heading', { name: 'Quan hệ & tư liệu', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('Tìm người trong cây', { exact: true })).toBeVisible();
  expect(traffic.writes).toEqual([]);
  expect(problems).toEqual([]);
});

test('owner: every Stitch screen opens with the clan data in plain words', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    ...subscriptionReads(true),
    ...libraryReads,
    ...restorationReads(true),
  });
  const problems = watchConsole(page);
  await signIn(page, rec);
  const sidebar = page.locator('aside.desktop-sidebar');
  await sidebar.getByRole('button', { name: 'Quản lý', exact: true }).click();
  await expect(sidebar.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toBeVisible();
  for (const screen of ownerScreens) {
    await go(page, screen);
    if (screen === '/subscription') {
      await expect(page.getByText('Chưa có đơn mua gói', { exact: true })).toBeVisible();
      await expect(page.locator('main')).not.toContainText(/vnpay/i);
    }
    await expect.soft(page.locator('main h1').first(), screen).toBeVisible();
    await expect.soft(page.locator('main [role="alert"]'), `${screen}: error state`).toHaveCount(0);
    await expectPlainWords(page, screen);
  }
  expect(traffic.misses, 'reads without a recorded reply').toEqual([]);
  expect(traffic.unauthorized, 'reads without the session token').toEqual([]);
  expect(traffic.writes.map((write) => `${write.method} ${write.path}`)).toEqual([]);
  expect(problems).toEqual([]);
});

test('member: the same screens open, while owner tools stay hidden without ownership', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  // A role in the login answer is forged on purpose: it must not unlock anything.
  const traffic = await serve(
    page,
    rec,
    {
      ...subscriptionReads(false),
      ...libraryReads,
      ...restorationReads(false),
      ...memberQueueRefusal,
    },
    { role: 'CLAN_ADMINISTRATOR' },
  );
  const problems = watchConsole(page);
  await signIn(page, rec);
  const sidebar = page.locator('aside.desktop-sidebar');
  // Ownership comes from the member-list probe (403 here), never from a role name.
  await expect(sidebar.getByRole('link', { name: 'Quản trị dòng họ', exact: true })).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Thêm thành viên' })).toHaveCount(0);
  for (const screen of sharedScreens) {
    await go(page, screen);
    await expect.soft(page.locator('main h1').first(), screen).toBeVisible();
    await expect.soft(page.locator('main [role="alert"]'), `${screen}: error state`).toHaveCount(0);
    await expectPlainWords(page, screen);
  }
  await go(page, '/family-records?member=9&tab=duplicates');
  await expect(page.getByRole('tab', { name: /Hồ sơ trùng/ })).toHaveCount(0);
  for (const screen of ['/administration', '/administration/permissions']) {
    await go(page, screen);
    await expect(page.getByText('Khu vực dành cho chủ dòng họ')).toBeVisible();
    await expect(page.locator('main form')).toHaveCount(0);
  }
  expect(traffic.misses, 'reads without a recorded reply').toEqual([]);
  expect(traffic.unauthorized, 'reads without the session token').toEqual([]);
  expect(traffic.writes.map((write) => `${write.method} ${write.path}`)).toEqual([]);
  expect(problems).toEqual([]);
});

test('archive waits for branch verification and blocks a branch root', async ({ page }) => {
  const rec = recording('owner');
  let loads = 0;
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/branches': async (route) => {
      if (!loads++) return route.fulfill({ status: 503, json: envelope(503, null, 'UNAVAILABLE') });
      await route.fulfill({
        json: envelope(
          200,
          paged([
            {
              id: 14,
              treeId: 3,
              version: 0,
              name: 'Chi gốc',
              rootMemberId: 9,
              parentBranchId: null,
              status: 'ACTIVE',
              headUserId: null,
              managementEnabled: false,
              leadershipVersion: 0,
            },
          ]),
        ),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await page.getByRole('button', { name: 'Lưu trữ hồ sơ' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lưu trữ hồ sơ?' });
  await expect(dialog).toContainText('Chưa kiểm tra được các chi');
  const archive = dialog.getByRole('button', { name: 'Lưu trữ', exact: true });
  await expect(archive).toBeDisabled();
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await expect(dialog).toContainText('Chi gốc');
  await expect(archive).toBeDisabled();
  expect(traffic.writes).toEqual([]);
});

test('a confirmation opened from a styled section still reads like every other dialog', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('owner');
  await serve(page, rec, subscriptionReads(true));
  await signIn(page, rec);
  // The section's own title, text and button colours must not reach the dialog opened from it
  // (the deactivation answer once turned red on red and could not be read).
  const expectOwnLook = async (dialog: Locator, answer: string) => {
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveCSS('font-size', '23px');
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveCSS('color', 'rgb(1, 45, 29)');
    await expect(dialog.locator('p').first()).toHaveCSS('font-size', '14px');
    await expect(dialog.getByRole('button', { name: answer })).toHaveCSS(
      'color',
      'rgb(255, 255, 255)',
    );
    await expect(dialog.getByRole('button', { name: 'Để sau' })).toHaveCSS(
      'color',
      'rgb(1, 45, 29)',
    );
    await dialog.getByRole('button', { name: 'Để sau' }).click();
    await expect(dialog).toBeHidden();
  };

  await go(page, '/account');
  // N7: sole clan owner must transfer ownership before deactivating their account.
  await expect(page.getByRole('button', { name: 'Vô hiệu hóa tài khoản' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Chuyển quyền chủ dòng họ' })).toBeVisible();

  await go(page, '/administration/permissions');
  await page.getByRole('button', { name: /^Lê Thị Ngọc/ }).click();
  await page.getByRole('button', { name: 'Gỡ liên kết', exact: true }).click();
  await expectOwnLook(page.getByRole('dialog', { name: 'Gỡ liên kết hồ sơ?' }), 'Gỡ liên kết');

  await go(page, '/members/9');
  await page.getByRole('tab', { name: 'Hồ sơ', exact: true }).click();
  await page.getByRole('button', { name: 'Lưu trữ hồ sơ' }).click();
  // Round 7, P1-4: archiving the person a memorial is for takes it off the members' calendar.
  await expect(page.getByRole('dialog', { name: 'Lưu trữ hồ sơ?' })).toContainText(
    'Sự kiện giỗ gắn với người này (nếu có) cũng sẽ ẩn khỏi lịch của thành viên.',
  );
  await expectOwnLook(page.getByRole('dialog', { name: 'Lưu trữ hồ sơ?' }), 'Lưu trữ');
});

test('the account page leads to the handover section, still in sight once the settings above have loaded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, {
    ...subscriptionReads(true),
    // The tree's settings sit above the section and arrive late, pushing it down.
    'GET /family-trees/3': async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      await route.fulfill({ status: 200, json: rec.reads['/family-trees/3']!.body });
    },
  });
  await signIn(page, rec);
  await go(page, '/account');
  await page.getByRole('link', { name: 'Chuyển quyền chủ dòng họ' }).click();
  await expect(page.getByText('Từ ngữ theo vùng miền')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bàn giao quyền chủ dòng họ' })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByLabel('Email tài khoản nhận bàn giao')).toBeInViewport({ ratio: 1 });
  // Once the reader moves on their own, a late change above no longer pulls them back.
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, -5000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.evaluate(() => {
    const late = document.createElement('div');
    late.style.height = '300px';
    document.querySelector('.privacy-main')!.prepend(late);
  });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('handing the clan over asks for its name, sends one request and leaves a lasting confirmation', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const clan = (rec.reads['/clans/3']!.body as { data: { name: string } }).data;
  const sent: unknown[] = [];
  await serve(page, rec, {
    ...subscriptionReads(true),
    'GET /clans/3/member-candidates': answer(200, {
      userId: 22,
      fullName: 'Lê Thị Ngọc',
      email: 'ngoc@vietlineage.test',
      alreadyMember: true,
      membershipStatus: 'ACTIVE',
    }),
    'POST /clans/3/transfer-ownership': (route, call) => {
      sent.push(call.body);
      return route.fulfill({ status: 200, json: envelope(200, clan) });
    },
    // The owner's own list is refused as soon as the clan has changed hands.
    'GET /clans/3/members?page=0&size=1': (route) =>
      sent.length
        ? route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') })
        : route.fulfill({
            status: 200,
            json: rec.reads['/clans/3/members?page=0&size=1']!.body,
          }),
  });
  await signIn(page, rec);
  await go(page, '/settings/privacy');
  await page.getByRole('button', { name: 'Bắt đầu bàn giao dòng họ' }).click();
  await page.getByLabel('Email tài khoản nhận bàn giao').fill('ngoc@vietlineage.test');
  await page.getByRole('button', { name: 'Tra cứu' }).click();
  await page.getByRole('checkbox', { name: /Tôi xác nhận muốn chuyển giao/ }).check();
  await page.getByRole('button', { name: 'Xác nhận chuyển quyền' }).click();
  const dialog = page.getByRole('dialog', { name: 'Xác nhận bàn giao quyền chủ dòng họ' });
  const confirm = dialog.getByRole('button', { name: 'Bàn giao ngay' });
  await expect(dialog).toContainText('Lê Thị Ngọc');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('Dòng họ khác');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill(clan.name);
  await page.screenshot({ path: testInfo.outputPath('handover-dialog-1280.png') });
  await confirm.click();
  await expect(dialog).toBeHidden();
  // The section goes with the right to use it; the answer does not.
  await expect(page.locator('#transfer-ownership')).toHaveCount(0);
  const done = page.getByRole('status').filter({ hasText: 'Đã bàn giao quyền chủ dòng họ' });
  await expect(done).toContainText('Lê Thị Ngọc');
  await expect(done).toContainText(clan.name);
  await expect(done).toBeInViewport({ ratio: 1 });
  await expect(done).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('handover-done-1280.png') });
  expect(sent).toEqual([{ newOwnerUserId: 22 }]);
});

test('a profile or an event that is gone offers the way back instead of “Thử lại” (V9)', async ({
  page,
}) => {
  const rec = recording('owner');
  await serve(page, rec, subscriptionReads(true));
  await signIn(page, rec);
  await go(page, '/members/999999');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Không tìm thấy hồ sơ này' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Thử lại/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Tất cả thành viên' })).toBeVisible();
  await go(page, '/events/999999');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Không tìm thấy sự kiện này' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Thử lại/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Lịch sự kiện' })).toBeVisible();
});

test('a link-like "Thử lại" looks like a link, and the search hint is not cut (V6-11)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, {
    'POST /family-trees/3/members/duplicate-check': answer(503, null, 'SERVICE_UNAVAILABLE'),
  });
  await signIn(page, rec);
  await go(page, '/members/new');
  await page
    .getByLabel(/Họ và tên/)
    .first()
    .fill('Lê Đình Thử');
  const retry = page.getByRole('button', { name: 'Thử lại', exact: true });
  await expect(retry).toBeVisible();
  await expect(retry).toHaveCSS('border-top-width', '0px');
  await expect(retry).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await go(page, '/members');
  const search = page.getByRole('searchbox', { name: 'Tìm thành viên' });
  // The whole hint fits the box at 1280 px (it used to read "…hoặc têr").
  expect(
    await search.evaluate((input) => {
      const field = input as HTMLInputElement;
      const style = getComputedStyle(field);
      const context = document.createElement('canvas').getContext('2d')!;
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room =
        field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return context.measureText(field.placeholder).width <= room;
    }),
  ).toBe(true);
});

test('clans with alike names are told apart by their code in the chooser (V6-4)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, subscriptionReads(true));
  await signIn(page, rec);
  await page.getByRole('button', { name: /^Dòng họ đang xem/ }).click();
  const chooser = page.getByRole('dialog', { name: 'Chọn dòng họ', exact: true });
  await expect(chooser.getByText('Mã THU-HO-TRAN', { exact: true })).toBeVisible();
  await expect(chooser.getByText('Mã HO-LE-DINH', { exact: true })).toBeVisible();
});

test('until a clan is chosen the menu dims what needs one, and pointing at it says why', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, subscriptionReads(true));
  await page.clock.setFixedTime(new Date(rec.meta.recordedAt));
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(rec.meta.user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('StitchContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chọn dòng họ của bạn' })).toBeVisible({
    timeout: 15_000,
  });
  const waiting = page
    .locator('aside.desktop-sidebar .nav-item')
    .filter({ hasText: 'Cây gia phả' });
  await expect(waiting).toHaveAttribute('aria-disabled', 'true');
  await expect(waiting).toHaveAttribute('title', 'Chọn dòng họ trước để mở mục này');
  // The reason is a tooltip: the item must take the pointer for the browser to show it.
  await waiting.hover({ timeout: 5000 });
  await expect(waiting).toHaveCSS('cursor', 'not-allowed');
  await expect(waiting).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await waiting.click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('a clan without a tree is told to make one, not that all is in order (V6-3)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, {
    ...subscriptionReads(true),
    'GET /family-trees': answer(200, paged([], 20)),
  });
  await signIn(page, rec);
  await go(page, '/dashboard');
  await expect(page.getByText('Tạo cây gia phả đầu tiên')).toBeVisible();
  await expect(page.getByText('Không có việc cần xử lý')).toHaveCount(0);
  await expect(page.locator('main .button-primary:visible')).toHaveText(/Lập cây gia phả/);
});

test('an empty library offers one strong button, not two (V6-10)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, { ...libraryReads, ...subscriptionReads(true) });
  await signIn(page, rec);
  await go(page, '/heritage');
  await expect(page.getByText('Thư viện chưa có album nào')).toBeVisible();
  await expect(page.locator('main .button-primary:visible')).toHaveCount(1);
  await expect(page.locator('main .empty-state svg.lucide-search-x')).toHaveCount(0);
});

test('the "Chưa rõ" chip counts what it filters, not missing people as well (V6-1)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const recorded = rec.reads['/family-trees/3/members/search?page=0&size=1'] as {
    body: { data: Record<string, unknown> };
  };
  const count = (value: number) =>
    answer(200, { ...recorded.body.data, totalElements: value, scopedTotalElements: value });
  // 17 people: 12 alive, 3 dead, 1 missing ("Mất tích") and 1 unknown.
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/members/search?page=0&size=1': count(17),
    'GET /family-trees/3/members/search?page=0&size=1&lifeStatus=UNKNOWN': count(1),
  });
  await signIn(page, rec);
  await go(page, '/members');
  const chip = page.getByRole('button', { name: /^Chưa rõ/ });
  await expect(chip.locator('strong')).toHaveText('1');
  expect(traffic.misses).toEqual([]);
});

test('permissions name a member account before any profile is linked (N6-7)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const active = rec.reads['/clans/3/members?page=0&size=100&status=ACTIVE'] as {
    body: { data: { content: Record<string, unknown>[] } };
  };
  const rows = [
    ...active.body.data.content,
    {
      id: 9,
      userId: 7,
      clanId: 3,
      roleId: null,
      roleName: null,
      status: 'ACTIVE',
      joinedAt: '2026-10-23T08:00:00',
    },
  ];
  const traffic = await serve(page, rec, {
    'GET /clans/3/members?page=0&size=100&status=ACTIVE': answer(200, paged(rows, 100)),
    // The same account list the event form uses for "Người phụ trách".
    'GET /clans/3/events/responsible-candidates?page=0&size=20': answer(
      200,
      paged([{ userId: 7, fullName: 'Người xem thử' }]),
    ),
  });
  await signIn(page, rec);
  await go(page, '/administration/permissions');
  const row = page.getByRole('button', { name: /^Người xem thử/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Chưa liên kết hồ sơ');
  await expect(page.getByText(/Tài khoản #7/)).toHaveCount(0);
  expect(traffic.misses).toEqual([]);
});

test('an invitation is not created for yourself, a joined member or a pending email (N6-6)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const list = rec.reads['/invitations?clanId=3&page=0&size=100'] as {
    body: { data: { content: Record<string, unknown>[] } };
  };
  const pending = {
    id: 2,
    clanId: 3,
    inviterId: 1,
    inviteeEmail: 'cho.loi.moi@example.test',
    inviteeId: null,
    inviteCode: 'A1B2C3D4E5F6',
    status: 'PENDING',
    expiredAt: '2026-12-06T10:00:00',
  };
  const traffic = await serve(page, rec, {
    'GET /invitations?clanId=3&page=0&size=100': answer(
      200,
      paged([...list.body.data.content, pending], 100),
    ),
  });
  await signIn(page, rec);
  await go(page, '/administration/permissions');
  await page.getByRole('button', { name: 'Mời thành viên', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Mời thành viên tham gia' });
  const email = dialog.getByLabel('Email người được mời');
  const create = dialog.getByRole('button', { name: 'Tạo lời mời' });
  await email.fill(String(rec.meta.user.email).toUpperCase());
  await expect(dialog.getByRole('alert')).toContainText('email tài khoản của bạn');
  await expect(create).toBeDisabled();
  await email.fill('fe-preview-member@example.test');
  await expect(dialog.getByRole('alert')).toContainText('đã tham gia dòng họ');
  await expect(create).toBeDisabled();
  await email.fill(' Cho.Loi.Moi@example.test ');
  await expect(dialog.getByRole('alert')).toContainText('đã có lời mời đang chờ');
  await expect(dialog.getByText('A1B2C3D4E5F6')).toBeVisible();
  await expect(create).toBeDisabled();
  await email.fill('nguoi.moi@example.test');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(create).toBeEnabled();
  expect(traffic.writes.filter((call) => call.path === '/invitations')).toEqual([]);
});

test('a malformed email is named under its box, never sent nor shown as JSON (round 7, P0-2)', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const traffic = await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/administration/permissions');
  const problem = 'Email chưa đúng dạng, ví dụ ten@gmail.com.';

  await page.getByRole('button', { name: 'Mời thành viên', exact: true }).click();
  const invite = page.getByRole('dialog', { name: 'Mời thành viên tham gia' });
  const invitee = invite.getByLabel('Email người được mời');
  const create = invite.getByRole('button', { name: 'Tạo lời mời' });
  for (const typed of ['a@b.c', 'ten..hai@gmail.com']) {
    await invitee.fill(typed);
    await expect(invite.getByRole('alert')).toHaveText(problem);
    await expect(invitee).toHaveAttribute('aria-invalid', 'true');
    await expect(create).toBeDisabled();
  }
  await page.screenshot({ path: testInfo.outputPath('invite-malformed-1280.png') });
  await invitee.fill('ten@gmail.com');
  await expect(invite.getByRole('alert')).toHaveCount(0);
  await expect(create).toBeEnabled();
  await invite.getByRole('button', { name: 'Hủy', exact: true }).click();
  expect(traffic.writes).toEqual([]);
});

test('the owner can only invite: no button adds an account without its consent (round 7, P0-5)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const traffic = await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/administration/permissions');
  for (const tab of [/^Tài khoản & quyền/, /^Lời mời/]) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('button', { name: 'Mời thành viên', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Thêm tài khoản/ })).toHaveCount(0);
  }
  expect(traffic.calls.filter((call) => call.path.includes('member-candidates'))).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('a failed invitation names what failed, and an address the dialogs refuse keeps the invitation list (round 7, P2-2, P2-29)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const list = rec.reads['/invitations?clanId=3&page=0&size=100'] as {
    body: { data: { content: Record<string, unknown>[] } };
  };
  // The server takes `a@b` when an invitation is made straight through the API.
  const odd = {
    id: 9,
    clanId: 3,
    inviterId: 1,
    inviteeEmail: 'a@b',
    inviteeId: null,
    inviteCode: 'Z9Y8X7W6V5U4',
    status: 'PENDING',
    expiredAt: '2026-12-06T10:00:00',
  };
  const traffic = await serve(page, rec, {
    'GET /invitations?clanId=3&page=0&size=100': answer(
      200,
      paged([...list.body.data.content, odd], 100),
    ),
    'POST /invitations': answer(500, null, 'INTERNAL_SERVER_ERROR'),
  });
  await signIn(page, rec);
  await go(page, '/administration/permissions');

  await page.getByRole('button', { name: 'Mời thành viên', exact: true }).click();
  const invite = page.getByRole('dialog', { name: 'Mời thành viên tham gia' });
  await invite.getByLabel('Email người được mời').fill('nguoi.moi@example.test');
  await invite.getByRole('button', { name: 'Tạo lời mời' }).click();
  await expect(invite).toContainText('Chưa tạo được lời mời');
  await expect(invite).not.toContainText('Chưa tải được');
  expect(traffic.writes.filter((call) => call.path === '/invitations')).toHaveLength(1);
  await invite.getByRole('button', { name: 'Hủy', exact: true }).click();

  await page.getByRole('tab', { name: /^Lời mời/ }).click();
  await expect(page.getByRole('cell', { name: 'a@b', exact: true })).toBeVisible();
  await expect(page.getByText('Chưa tải được lời mời')).toHaveCount(0);
});

test('deactivating an account stays locked until every clan of it has been checked (N7)', async ({
  page,
}) => {
  const rec = recording('member');
  let answered = false;
  await serve(page, rec, {
    ...subscriptionReads(false),
    // The ownership check fails once (server error), then answers that the member owns nothing.
    'GET /clans/3/members?page=0&size=1': (route) =>
      answered
        ? route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') })
        : route.fulfill({ status: 500, json: envelope(500, null, 'INTERNAL_SERVER_ERROR') }),
  });
  await signIn(page, rec);
  await go(page, '/account');
  await expect(page.getByRole('status').filter({ hasText: 'Chưa kiểm được quyền' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vô hiệu hóa tài khoản' })).toBeDisabled();
  answered = true;
  await page.getByRole('button', { name: 'Kiểm tra lại' }).click();
  await expect(page.getByRole('button', { name: 'Vô hiệu hóa tài khoản' })).toBeEnabled();
});

test('a donation pledge is refused honestly while the receiving bank is unapproved', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  const pledges: { headers: Record<string, string>; body: unknown }[] = [];
  const traffic = await serve(page, rec);
  // Registered after the replay, so it answers first; other methods fall back to the replay.
  await page.route('**/api/v1/clans/*/donation-campaigns/*/donations', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    pledges.push({
      headers: route.request().headers(),
      body: route.request().postDataJSON() as unknown,
    });
    return route.fulfill({
      status: 409,
      json: envelope(409, null, 'DONATION_BANK_POLICY_UNAPPROVED'),
    });
  });
  await signIn(page, rec);
  await go(page, '/donations');
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Số tiền dự định đóng góp').fill('500000');
  await dialog.getByLabel('Lời nhắn (không bắt buộc)').fill('Gia đình góp quỹ khuyến học');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Gửi đăng ký' }).click();
  await expect(dialog.getByText('Chưa mở đăng ký đóng góp trực tuyến')).toBeVisible();
  await expect(dialog.getByText(/Chưa có khoản nào được ghi/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Gửi đăng ký' })).toHaveCount(0);
  expect(pledges).toHaveLength(1);
  expect(pledges[0]!.headers['idempotency-key']).toMatch(/^[A-Za-z0-9-]{16,}$/);
  const pledge = pledges[0]!.body as Record<string, unknown>;
  expect(Number(pledge.amount)).toBe(500000);
  expect(pledge).toMatchObject({
    currency: 'VND',
    message: 'Gia đình góp quỹ khuyến học',
    expectedCampaignVersion: expect.any(Number),
    expectedFundAccountVersion: expect.any(Number),
  });
  await expectPlainWords(page, 'donation refusal');
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  // Reopening shows the known state at once instead of inviting another doomed attempt.
  await page.getByRole('button', { name: 'Chung tay với đợt này' }).click();
  await expect(
    page.locator('dialog[open]').getByText('Chưa mở đăng ký đóng góp trực tuyến'),
  ).toBeVisible();
  await expect(page.locator('dialog[open]').getByLabel('Số tiền dự định đóng góp')).toBeHidden();
  expect(pledges).toHaveLength(1);
  expect(traffic.misses).toEqual([]);
});

test('a report keeps one request id and says the intake channel is being finished', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  const bodies: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    ...memberQueueRefusal,
    'POST /clans/3/reports': async (route, call) => {
      bodies.push(call.body as Record<string, unknown>);
      await route.fulfill({ status: 503, json: envelope(503, null, 'REPORT_POLICY_UNAVAILABLE') });
    },
  });
  await signIn(page, rec);
  // The member page's "Gửi phản ánh về hồ sơ" opens the form with that person chosen.
  await go(page, '/requests?member=9');
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Gửi phản ánh' })).toBeVisible();
  await dialog
    .getByLabel('Điều bạn thấy chưa đúng')
    .fill('Năm sinh ghi 1972 nhưng phả ký gia đình ghi năm 1971.');
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(dialog.getByText('Gửi phản ánh trực tuyến đang hoàn thiện')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toHaveCount(0);
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({
    target: { type: 'FAMILY_MEMBER', treeId: 3, memberId: 9 },
    reasonCode: expect.any(String),
    description: 'Năm sinh ghi 1972 nhưng phả ký gia đình ghi năm 1971.',
    concernsOwner: false,
  });
  expect(String(bodies[0]!.requestId)).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  await expectPlainWords(page, 'report refusal');
  expect(traffic.misses).toEqual([]);
});

test('the activity log names an archived person instead of calling them hidden or deleted (round 7, P0-8)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  const graphKey = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';
  const graph = (rec.reads[graphKey]!.body as { data: { nodes: Record<string, unknown>[] } }).data;
  // Created, then archived: the tree everyone reads leaves them out, the owner's archived view not.
  const archived = { ...graph.nodes[0]!, id: 40, fullName: 'Lê Văn Lưu', archived: true };
  const entry = (id: number, actionType: string, createdAt: string) => ({
    id,
    actorId: rec.meta.user.id,
    actionType,
    entityType: 'MEMBER',
    entityId: 40,
    oldValue: null,
    newValue: '{"version":1}',
    createdAt,
  });
  const traffic = await serve(page, rec, {
    'GET /family-trees/3/history': answer(
      200,
      paged(
        [entry(2, 'ARCHIVE', '2026-12-01T09:05:00'), entry(1, 'CREATE', '2026-12-01T09:00:00')],
        100,
      ),
    ),
    [`GET ${graphKey}&includeArchived=true`]: answer(200, {
      ...graph,
      nodes: [...graph.nodes, archived],
    }),
  });
  await signIn(page, rec);
  await go(page, '/administration/activity');
  const table = page.getByLabel('Bảng nhật ký hoạt động', { exact: true });
  await expect(table.getByRole('link', { name: 'Lê Văn Lưu (đã lưu trữ)' })).toHaveCount(2);
  await expect(table).not.toContainText('Hồ sơ đã ẩn hoặc đã xóa');
  // The log says up front what it keeps, so nobody expects old and new values from it.
  await expect(page.locator('main')).toContainText('chưa lưu nội dung trước và sau khi sửa');
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('a proposal sent in parts never sends the accepted part twice', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const rec = recording('member');
  const graphKey = '/family-trees/3/graph?maxNodes=500&maxEdges=1500&direction=FAMILY&depth=20';
  const graph = (rec.reads[graphKey]!.body as { data: { nodes: Record<string, unknown>[] } }).data;
  // The husband's profile is already in the tree but not yet linked to his wife.
  const husband = {
    ...graph.nodes.find((node) => node.id === 15)!,
    id: 30,
    fullName: 'Phan Văn Tài',
    birthYear: 1974,
    earliestBirth: '1974-01-01',
    latestBirth: '1974-12-31',
  };
  const proposals: Record<string, unknown>[] = [];
  const traffic = await serve(page, rec, {
    [`GET ${graphKey}`]: (route) =>
      route.fulfill({ json: envelope(200, { ...graph, nodes: [...graph.nodes, husband] }) }),
    'GET /family-trees/3/consanguinity?fromMemberId=16&toMemberId=30': answer(200, {
      treeId: 3,
      graphVersion: 1,
      fromMemberId: 16,
      toMemberId: 30,
      status: 'UNDETERMINED',
      fromPath: [16],
      toPath: [30],
      limitReached: false,
    }),
    // Her profile page lists sources; none were recorded for her.
    'GET /family-trees/3/evidence?memberId=16&page=0&size=20': answer(200, paged([])),
    'POST /family-trees/3/proposals': async (route, call) => {
      const body = call.body as Record<string, unknown>;
      proposals.push(body);
      // The profile change is accepted for review; the marriage is refused.
      if (proposals.length > 1)
        return route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
      await route.fulfill({
        status: 201,
        json: envelope(201, {
          id: 40,
          version: 0,
          treeId: 3,
          proposerId: rec.meta.user.id,
          action: body.action,
          targetId: body.targetId,
          title: body.title,
          description: body.description,
          status: 'PENDING',
          payloadJson: JSON.stringify(body.payload),
        }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/members/16/edit');
  await page.getByLabel('Quê quán', { exact: true }).fill('Thạch Hà, Hà Tĩnh');
  const spouse = page.getByRole('combobox', { name: 'Vợ/chồng', exact: true });
  await spouse.fill('Phan Văn');
  await page.getByRole('option', { name: /Phan Văn Tài/ }).click();
  await page.getByLabel('Lý do chỉnh sửa *').fill('Theo sổ hộ khẩu và giấy đăng ký kết hôn.');
  await page.getByRole('button', { name: /Gửi đề xuất/ }).click();
  await expect(page).toHaveURL(/\/members\/16\?proposed=1&relationIssues=1$/);
  await expect(page.locator('.notice[role="status"]')).toContainText(
    'Đã gửi đề xuất để chủ dòng họ xét duyệt. Hồ sơ chỉ thay đổi sau khi được duyệt. 1 quan hệ gia đình chưa gửi được — hãy thử gửi lại.',
  );
  expect(proposals).toHaveLength(2);
  expect(proposals[0]).toMatchObject({
    action: 'PATCH_MEMBER',
    targetId: 16,
    payload: { hometown: 'Thạch Hà, Hà Tĩnh', expectedVersion: expect.any(Number) },
  });
  expect(proposals[1]).toMatchObject({
    action: 'CREATE_RELATIONSHIP',
    payload: { fromMemberId: 16, toMemberId: 30, relationshipType: 'SPOUSE' },
  });
  await expectPlainWords(page, 'proposal sent in parts');
  expect(traffic.misses).toEqual([]);
});

test('a double click on “Gửi đề xuất” sends the proposal once; the button stays locked until the page changes (round 7, P0-1)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('member');
  const proposals: Record<string, unknown>[] = [];
  await serve(page, rec, {
    'GET /family-trees/3/evidence?memberId=16&page=0&size=20': answer(200, paged([])),
    'POST /family-trees/3/proposals': (route, call) => {
      const body = call.body as Record<string, unknown>;
      proposals.push(body);
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          id: 40 + proposals.length,
          version: 0,
          treeId: 3,
          proposerId: rec.meta.user.id,
          action: body.action,
          targetId: body.targetId,
          title: body.title,
          description: body.description,
          status: 'PENDING',
          payloadJson: JSON.stringify(body.payload),
        }),
      });
    },
  });
  await slowWrites(page, '**/api/v1/family-trees/3/proposals', 60);
  await signIn(page, rec);
  await go(page, '/members/16/edit');
  await page.getByLabel('Quê quán', { exact: true }).fill('Thạch Hà, Hà Tĩnh');
  await page.getByLabel('Lý do chỉnh sửa *').fill('Theo sổ hộ khẩu.');
  const labels = await watchButton(page, /^(Gửi đề xuất|Đang lưu…)$/);
  const send = page.getByRole('button', { name: /^(Gửi đề xuất|Đang lưu…)$/ });
  await send.click();
  // The second press of a real double click, about 100 ms later.
  await page.waitForTimeout(100);
  await send.click({ force: true, timeout: 500 }).catch(() => {});
  await expect(page).toHaveURL(/\/members\/16\?proposed=1$/);
  expect(proposals).toHaveLength(1);
  expect(await labels()).toEqual(['Gửi đề xuất', 'Đang lưu…', 'không còn']);
});

// Guest page states and actions are covered in backend-guest.spec.ts; this only checks wording.
test('guest links say plainly what is not open yet', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ status: 503, json: envelope(503, null, 'WEBSITE_SHARING_UNAVAILABLE') }),
  );
  await page.goto('/families/ho-le-dinh');
  await expect(
    page.getByRole('heading', { name: 'Trang dòng họ chưa mở cho khách' }),
  ).toBeVisible();
  await expectPlainWords(page, 'guest website');
  await page.goto('/public/members/vl-minh');
  await expect(page.getByRole('heading', { name: 'Hồ sơ chia sẻ chưa sẵn sàng' })).toBeVisible();
  await expectPlainWords(page, 'guest member');
});

test('sign-in screens hide unavailable options and keep home notes plain', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/v1/**', (route) => route.abort('blockedbyclient'));
  await page.goto('/login');
  await expect(page.getByRole('checkbox', { name: /Ghi nhớ đăng nhập/ })).toHaveCount(0);
  await expect(page.locator('.login-options')).not.toContainText('Đang hoàn thiện');
  await expect(page.getByRole('link', { name: /Facebook/i })).toHaveCount(0);
  // Google is offered inline on /login and /register only when its client ID is configured.
  const googleConfigured = await page.evaluate(async () => {
    const modulePath = '/src/shared/config/env.ts';
    return Boolean((await import(modulePath)).appConfig.googleOAuthClientId);
  });
  await expect(page.locator('.google-signin-slot')).toHaveCount(googleConfigured ? 1 : 0);
  await expectPlainWords(page, 'login');
  await page.goto('/register');
  await expect(page.locator('.google-signin-slot')).toHaveCount(googleConfigured ? 1 : 0);
  await page.goto('/login/google');
  await expect(page).toHaveURL(/\/login$/);
  await expectPlainWords(page, 'login/google redirect');
  await page.goto('/login/facebook');
  await expect(page.getByRole('heading', { name: 'Nhà cung cấp không được hỗ trợ' })).toBeVisible();
  await page.goto('/');
  await page.locator('.home-support-note summary').click();
  await expect(page.locator('.home-support-note p')).not.toContainText('Đang hoàn thiện');
  await expectPlainWords(page, 'home');
});

/** Readable content (P1-12): visible text under 12 px, outside drawings and miniatures. */
async function textUnder12px(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const skip = [
      '.genealogy-scroll',
      '.api-tree-minimap',
      '.public-editor-preview-column',
      '[class*="api-site-preview"]',
      '[aria-hidden="true"]',
      '.sr-only',
      '.avatar',
    ].join(', ');
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const element = node.parentElement;
      if (!text || !element || element.closest(skip) || !element.getClientRects().length) continue;
      const size = parseFloat(getComputedStyle(element).fontSize);
      if (size < 12)
        found.add(
          `${element.tagName.toLowerCase()}.${[...element.classList].join('.')} ${size}px “${text.slice(0, 24)}”`,
        );
    }
    return [...found];
  });
}
/** WCAG contrast of an element's text on the first opaque background behind it. */
async function contrastOf(locator: Locator) {
  return locator.evaluate((element) => {
    const parse = (value: string) => {
      const numbers = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      const scale = value.startsWith('color(') ? 255 : 1;
      return {
        r: numbers[0]! * scale,
        g: numbers[1]! * scale,
        b: numbers[2]! * scale,
        a: numbers.length > 3 ? numbers[3]! : 1,
      };
    };
    const channel = (value: number) => {
      const v = value / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ({ r, g, b }: { r: number; g: number; b: number }) =>
      0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    let background = { r: 255, g: 255, b: 255, a: 1 };
    for (let node: Element | null = element; node; node = node.parentElement) {
      const color = parse(getComputedStyle(node).backgroundColor);
      if (color.a > 0.5) {
        background = color;
        break;
      }
    }
    const [light, dark] = [
      luminance(parse(getComputedStyle(element).color)),
      luminance(background),
    ].sort((a, b) => b - a);
    return (light! + 0.05) / (dark! + 0.05);
  });
}

test('owner screens keep content text at 12 px or more and the named grey text at 4.5:1 (P1-12)', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const rec = recording('owner');
  await serve(page, rec, { 'GET /me/subscription-orders': answer(200, paged([])) });
  await signIn(page, rec);
  const small: Record<string, string[]> = {};
  for (const screen of [
    '/dashboard',
    '/tree',
    '/members',
    '/members/9',
    '/family-records',
    '/relationships?view=generations',
    '/events',
    '/events/1',
    '/donations',
    '/website',
    '/administration/permissions',
  ]) {
    await go(page, screen);
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    if (screen === '/tree')
      await expect(page.locator('.api-tree-tools .more-actions-trigger')).toBeVisible();
    const found = await textUnder12px(page);
    if (found.length) small[screen] = found;
  }
  expect(small).toEqual({});
  // The grey text the round-6 audit measured under 4.5:1 on the cream background.
  await go(page, '/events');
  expect(await contrastOf(page.locator('.event-history-link'))).toBeGreaterThanOrEqual(4.5);
  await go(page, '/events/1');
  expect(await contrastOf(page.locator('.event-scope-pill'))).toBeGreaterThanOrEqual(4.5);
  await go(page, '/relationships');
  expect(
    await contrastOf(page.getByRole('button', { name: 'Tra cứu Đời & Thế hệ', exact: true })),
  ).toBeGreaterThanOrEqual(4.5);
  await go(page, '/members');
  const deceased = page.locator('.badge', { hasText: 'Đã mất' }).first();
  await expect(deceased).toBeVisible();
  expect(await contrastOf(deceased)).toBeGreaterThanOrEqual(4.5);
  await go(page, '/administration/permissions');
  const heading = page.locator('th').first();
  await expect(heading).toBeVisible();
  expect(await contrastOf(heading)).toBeGreaterThanOrEqual(4.5);
});
