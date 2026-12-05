import { expect, test } from '@playwright/test';
import {
  answer,
  envelope,
  recording,
  serve,
  signIn,
  go,
  paged,
  expectNoSideScroll,
} from '../support/stitch-replay';
test.skip(process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true', 'API contract fixtures.');
test.use({ viewport: { width: 1280, height: 720 } });
const token = 'A'.repeat(43);
const empty = { version: null, active: false, fields: [], expiresAt: null, sharePath: null };
const active = {
  version: 0,
  active: true,
  fields: ['fullName', 'avatarUrl'],
  expiresAt: null,
  sharePath: `/shared/profiles/${token}`,
};

test('owner chooses fields, acknowledges consent, creates QR and revokes', async ({ page }) => {
  const rec = recording('owner');
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/members/9/profile-share': answer(200, empty),
    'POST /family-trees/3/members/9/profile-share': answer(200, active),
    'POST /family-trees/3/members/9/profile-share/revoke': answer(200, {
      ...active,
      version: 1,
      active: false,
      sharePath: null,
    }),
  });
  await signIn(page, rec);
  await go(page, '/members/9?clanId=3&treeId=3');
  await expect(page.getByRole('button', { name: 'Mã QR', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chia sẻ hồ sơ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /Chia sẻ ·/ });
  await expect(dialog).toBeVisible();
  const consent = dialog.getByRole('checkbox', { name: /Tôi đã được/ });
  if (await consent.count()) {
    await expect(dialog.getByRole('button', { name: 'Tạo liên kết và QR' })).toBeDisabled();
    await consent.check();
  }
  await dialog.getByLabel('Quê quán', { exact: true }).check();
  await dialog.getByLabel('Thời hạn liên kết mới').selectOption('7');
  await dialog.getByRole('button', { name: 'Tạo liên kết và QR' }).click();
  await expect(dialog.getByRole('img', { name: 'Mã QR chia sẻ hồ sơ' })).toBeVisible();
  // Round 7, P1-7: a printed code dies with the next edit of the profile; say so beside it.
  await expect(dialog.getByRole('region', { name: 'Liên kết và mã QR' })).toContainText(
    'Mã sẽ ngừng hoạt động nếu hồ sơ thay đổi',
  );
  await expect(dialog.getByRole('link', { name: 'Tải QR PNG' })).toHaveAttribute(
    'download',
    'ho-so-chia-se-qr.png',
  );
  const write = traffic.writes.find((call) => call.path.endsWith('/profile-share'))!;
  expect(write.body).toMatchObject({
    fields: ['fullName', 'avatarUrl', 'hometown'],
    expectedVersion: null,
  });
  expect((write.body as { expiresAt: string }).expiresAt).toMatch(/Z$/);
  await expectNoSideScroll(page);
  await page.screenshot({ path: 'test-results/profile-share-desktop.png', fullPage: true });
  await dialog.getByRole('button', { name: 'Thu hồi liên kết' }).click();
  await expect(dialog.getByLabel('Liên kết chia sẻ công khai')).toHaveCount(0);
  await expect(dialog.getByText('Đã thu hồi.', { exact: false })).toBeVisible();
  expect(traffic.unauthorized).toEqual([]);
});

test('account can share itself without a genealogy link', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /users/me/profile-share': answer(200, empty),
    'POST /users/me/profile-share': answer(200, active),
  });
  await signIn(page, rec);
  await go(page, '/account');
  await expect(page.getByRole('button', { name: 'Mã QR', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chia sẻ hồ sơ', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /Chia sẻ ·/ });
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Tạo liên kết và QR' }).click();
  await expect(dialog.getByLabel('Liên kết chia sẻ công khai')).toHaveValue(
    new RegExp(`/shared/profiles/${token}$`),
  );
});

test('guest reads selected fields without authentication and loses access on revoke', async ({
  page,
}) => {
  let revoked = false;
  const traffic = await serve(page, recording('owner'), {
    [`GET /public/profiles/${token}`]: async (route, call) => {
      expect(call.headers.authorization).toBeUndefined();
      return route.fulfill({
        status: revoked ? 404 : 200,
        json: envelope(
          revoked ? 404 : 200,
          revoked
            ? null
            : {
                kind: 'MEMBER',
                fields: {
                  fullName: 'Bà Nguyễn Thị An',
                  hometown: 'Huế',
                  biography: '<script>alert(1)</script>',
                },
              },
        ),
      });
    },
  });
  await page.goto(`/shared/profiles/${token}`);
  await expect(page.getByRole('heading', { name: 'Bà Nguyễn Thị An' })).toBeVisible();
  await expect(page.getByText('<script>alert(1)</script>', { exact: true })).toBeVisible();
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  expect(traffic.unauthorized).toEqual([]);
  expect(traffic.calls.filter((call) => !call.path.startsWith('/public/'))).toHaveLength(0);
  await expectNoSideScroll(page);
  await page.screenshot({ path: 'test-results/profile-share-public.png', fullPage: true });
  revoked = true;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Liên kết không còn khả dụng' })).toBeVisible();
  await expect(page.getByText('Bà Nguyễn Thị An')).toHaveCount(0);
});

test('server denial never shows publishing controls', async ({ page }) => {
  const rec = recording('owner');
  await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /family-trees/3/members/9/profile-share': answer(403, null),
  });
  await signIn(page, rec);
  await go(page, '/members/9?clanId=3&treeId=3');
  await expect(page.getByRole('button', { name: 'Mã QR', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chia sẻ hồ sơ', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Chỉ chủ dòng họ');
  await expect(page.getByRole('button', { name: 'Tạo liên kết và QR' })).toHaveCount(0);
});

for (const width of [1280, 390]) {
  test(`shared profile stays readable at ${width}px with long text and an unavailable photo`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
    await page.route('https://portrait.invalid/missing.png', (route) =>
      route.fulfill({ status: 404, body: '' }),
    );
    const traffic = await serve(page, recording('owner'), {
      [`GET /public/profiles/${token}`]: answer(200, {
        kind: 'MEMBER',
        fields: {
          fullName: 'Lê Quang Trung',
          avatarUrl: 'https://portrait.invalid/missing.png',
          gender: 'MALE',
          birthDate: {
            calendar: 'SOLAR',
            precision: 'DAY',
            qualifier: 'EXACT',
            year: 1941,
            month: 2,
            day: 2,
          },
          hometown: 'Hà Nội',
          biography:
            'Bộ đội dẫn đường Trường Sơn trong thời kỳ kháng chiến.\nLuôn gìn giữ ký ức gia đình và trao truyền cho các thế hệ con cháu.',
        },
      }),
    });
    await page.goto(`/shared/profiles/${token}`);
    await expect(page.getByRole('heading', { name: 'Lê Quang Trung' })).toBeVisible();
    await expect(page.locator('.shared-profile-portrait svg')).toBeVisible();
    await expect(page.locator('.shared-profile-facts > div')).toHaveCount(3);
    await expect(page.getByText('Ngày mất', { exact: true })).toHaveCount(0);
    await expectNoSideScroll(page);
    const card = (await page.locator('.shared-profile-card').boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(width);
    if (width === 1280) expect(card.y + card.height).toBeLessThanOrEqual(720);
    await page.screenshot({
      path: `test-results/profile-share-redesign-${width}.png`,
      fullPage: true,
    });
    await page.route(`**/api/v1/public/profiles/${token}`, (route) =>
      route.fulfill({
        status: 200,
        json: envelope(200, {
          kind: 'MEMBER',
          fields: {
            fullName: 'Nguyễn Phúc Vĩnh Trường Minh An '.repeat(4),
            hometown: 'Địa danh rất dài '.repeat(12),
            biography: 'Ký ức gia đình. '.repeat(100),
          },
        }),
      }),
    );
    await page.reload();
    await expect(page.getByRole('heading', { name: /Nguyễn Phúc/ })).toBeVisible();
    await expectNoSideScroll(page);
    expect(traffic.unauthorized).toEqual([]);
  });
}

test('account share only shows the selected name without empty detail sections', async ({
  page,
}) => {
  await serve(page, recording('owner'), {
    [`GET /public/profiles/${token}`]: answer(200, {
      kind: 'USER',
      fields: { fullName: 'Nguyễn Minh An' },
    }),
  });
  await page.goto(`/shared/profiles/${token}`);
  await expect(page.getByRole('heading', { name: 'Nguyễn Minh An' })).toBeVisible();
  await expect(page.locator('.shared-profile-body')).toHaveCount(0);
  await expect(page.getByText('Giới tính', { exact: true })).toHaveCount(0);
  await expectNoSideScroll(page);
});
