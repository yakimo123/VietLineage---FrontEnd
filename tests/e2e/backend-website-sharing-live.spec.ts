import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  assertOwnedLoopback,
  call,
  fixtureEmail,
  register,
  suffixOf,
  uiLogin,
} from '../support/live-backend';
import { expectNoSideScroll, go } from '../support/stitch-replay';

/**
 * Sharing the clan page with guests on a real server: only against the isolated loopback H2
 * backend started with website sharing switched on (WEBSITE_SHARING_ENABLED=true and its own
 * limiter key). Every account, clan, page and code is fictional and made by the test itself.
 * With PLAYWRIGHT_SHARING_PUBLIC=true (WEBSITE_SHARING_PUBLIC_ENABLED=true) the public choice is
 * exercised too.
 */
test.skip(
  process.env.PLAYWRIGHT_SHARING_LIVE !== 'true',
  'Opt-in isolated loopback H2 backend with website sharing switched on; creates fictional records.',
);
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  viewport: { width: 1440, height: 1000 },
});
test.setTimeout(300_000);
const password = 'NativeSharingTest2026!';
test.beforeAll(({ baseURL }) => assertOwnedLoopback(baseURL));

const codesPanel = (page: Page) => page.locator('.api-codes');
const codeRow = (page: Page, id: number) =>
  codesPanel(page)
    .locator('.api-code-list > li')
    .filter({ hasText: `Mã #${id}` });

/** Issue a code in the editor; it is read off the screen once, never logged. */
async function issueCode(page: Page, uses: number) {
  const panel = codesPanel(page);
  await panel.getByLabel('Số lượt dùng').fill(String(uses));
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/website/access-codes') &&
      response.request().method() === 'POST',
  );
  await panel.getByRole('button', { name: 'Tạo mã' }).click();
  const response = await created;
  expect(response.status(), 'Code issued').toBe(201);
  const id = ((await response.json()) as { data: { metadata: { id: number } } }).data.metadata.id;
  const secret = (await panel.locator('.api-code-fresh code').innerText()).trim();
  expect(/^[A-Za-z0-9_-]{43}$/.test(secret), 'A 43-character code is shown once').toBe(true);
  await panel.getByRole('button', { name: 'Đã gửi xong' }).click();
  return { id, secret };
}

/** A visitor with no account, in a browser of their own. */
async function guestPage(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
  return context.newPage();
}
async function enterCode(guest: Page, slug: string, secret: string) {
  await guest.goto(`/families/${slug}`);
  await expect(guest.getByRole('heading', { name: 'Mở trang dòng họ' })).toBeVisible();
  await guest.getByLabel('Mã truy cập').fill(secret);
  await guest.getByRole('button', { name: 'Mở trang', exact: true }).click();
}

test('the owner shares the page by code; a guest reads it until the code is revoked or the page changes', async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const ownerEmail = fixtureEmail();
  const suffix = suffixOf(ownerEmail);
  const owner = await register(request, ownerEmail, password, 'Chủ trang chia sẻ thử riêng');
  const clan = await call<{ id: number; name: string }>(
    request,
    '/clans',
    'POST',
    {
      name: `Dòng họ chia sẻ ${suffix}`,
      code: `CS-${suffix}`,
      description: 'Bản thử riêng cho việc chia sẻ trang, không thay dữ liệu trình diễn.',
    },
    owner.accessToken,
  );
  const slug = `chia-se-${suffix}`;
  const title = 'Trang chia sẻ thử riêng';
  const site = await call<{ version: number }>(
    request,
    `/clans/${clan.id}/website`,
    'POST',
    { slug, title, description: 'Lời giới thiệu cho khách đọc thử.' },
    owner.accessToken,
  );
  const post = await call<{ id: number; version: number }>(
    request,
    `/clans/${clan.id}/website/posts`,
    'POST',
    {
      slug: 'ngay-gio-to',
      title: 'Ngày giỗ tổ thử riêng',
      content: 'Nội dung bài viết cho khách đọc thử.',
      excerpt: null,
    },
    owner.accessToken,
  );
  await call(
    request,
    `/clans/${clan.id}/website/publish`,
    'POST',
    { version: site.version, acknowledgeAudienceDisclosure: true },
    owner.accessToken,
    200,
  );
  await call(
    request,
    `/clans/${clan.id}/website/posts/${post.id}/publish`,
    'POST',
    { version: post.version, acknowledgeAudienceDisclosure: true },
    owner.accessToken,
    200,
  );

  // Owner: readers become “by code” after the warning; with the box left ticked, the post that
  // the change hides goes back on show for them in the same step.
  await uiLogin(page, ownerEmail, password, clan.name);
  await go(page, '/administration/public-page');
  const byCode = page.getByRole('radio', { name: /Bằng mã truy cập/ });
  await expect(byCode).toBeEnabled();
  await byCode.click();
  const change = page.getByRole('dialog', { name: 'Đổi người xem trang?' });
  await expect(change).toContainText('1 bài đã đăng sẽ chuyển sang ẩn');
  await expect(
    change.getByRole('checkbox', { name: 'Đăng lại 1 bài ngay sau khi đổi, cho người xem mới.' }),
  ).toBeChecked();
  await change.getByRole('checkbox', { name: /cả người ngoài có mã truy cập/ }).check();
  await change.getByRole('button', { name: 'Đổi người xem' }).click();
  await expect(change).toHaveCount(0);
  await expect(page.locator('.api-website-status dd').last()).toHaveText('Người có mã truy cập');
  const row = page
    .locator('.api-post-list > li')
    .filter({ has: page.getByRole('heading', { name: 'Ngày giỗ tổ thử riêng' }) });
  await expect(page.getByRole('status').filter({ hasText: 'Đã đăng lại 1 bài' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Ẩn bài' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Đăng lại' })).toHaveCount(0);
  const first = await issueCode(page, 2);
  await expect(codeRow(page, first.id)).toContainText('Đang dùng');

  // Guest: opens the page with the code and reads the post.
  const guest = await guestPage(browser, baseURL!);
  await enterCode(guest, slug, first.secret);
  await expect(guest.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(guest.getByRole('status').filter({ hasText: 'Bạn đang xem bằng mã' })).toBeVisible();
  await guest.getByRole('link', { name: /Ngày giỗ tổ thử riêng/ }).click();
  await expect(guest.getByText('Nội dung bài viết cho khách đọc thử.')).toBeVisible();
  await expectNoSideScroll(guest);

  // Owner: the guest's use shows in the count without reloading the page; revoking then works
  // in one go, and the list shows the use and the revocation.
  await expect(codeRow(page, first.id)).toContainText('Đã dùng 1/2 lượt', { timeout: 10_000 });
  await codeRow(page, first.id).getByRole('button', { name: 'Thu hồi' }).click();
  const revoke = page.getByRole('dialog', { name: `Thu hồi mã #${first.id}?` });
  await revoke.getByRole('button', { name: 'Thu hồi mã' }).click();
  await expect(revoke).toHaveCount(0);
  await expect(codeRow(page, first.id)).toContainText('Đã thu hồi');
  await expect(codeRow(page, first.id)).toContainText('Đã dùng 1/2 lượt');
  await enterCode(guest, slug, first.secret);
  await expect(guest.getByRole('alert')).toContainText('Mã chưa đúng, đã hết hạn');

  // Taking the page down ends the codes given out so far; one issued afterwards works.
  const second = await issueCode(page, 5);
  await page.getByRole('button', { name: 'Gỡ xuất bản' }).click();
  await page
    .getByRole('dialog', { name: 'Gỡ xuất bản trang dòng họ?' })
    .getByRole('button', { name: 'Gỡ xuất bản' })
    .click();
  await page.getByRole('button', { name: 'Xuất bản trang', exact: true }).click();
  const publishSite = page.getByRole('dialog', { name: 'Xuất bản trang dòng họ?', exact: true });
  await publishSite.getByRole('checkbox').check();
  await publishSite.getByRole('button', { name: 'Xuất bản', exact: true }).click();
  await expect(codeRow(page, second.id)).toContainText('Hết hiệu lực');
  await enterCode(guest, slug, second.secret);
  await expect(guest.getByRole('alert')).toContainText('Mã chưa đúng, đã hết hạn');
  const third = await issueCode(page, 1);
  await enterCode(guest, slug, third.secret);
  await expect(guest.getByRole('heading', { name: title, level: 1 })).toBeVisible();

  if (process.env.PLAYWRIGHT_SHARING_PUBLIC === 'true') {
    // Public: anyone with the address reads the page, no code needed.
    await page.getByRole('radio', { name: /Công khai/ }).click();
    const toPublic = page.getByRole('dialog', { name: 'Đổi người xem trang?' });
    await toPublic.getByRole('checkbox', { name: /bất kỳ ai có địa chỉ trang/ }).check();
    await toPublic.getByRole('button', { name: 'Đổi người xem' }).click();
    await expect(toPublic).toHaveCount(0);
    await expect(page.locator('.api-website-status dd').last()).toHaveText('Công khai');
    const visitor = await guestPage(browser, baseURL!);
    await visitor.goto(`/families/${slug}`);
    await expect(visitor.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(
      visitor.getByRole('status').filter({ hasText: 'Bạn đang xem bằng mã' }),
    ).toHaveCount(0);
    await visitor.context().close();
  }
  await guest.context().close();
});
