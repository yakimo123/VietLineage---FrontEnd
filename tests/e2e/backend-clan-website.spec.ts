import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  expectNoSideScroll,
  expectPlainWords,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';
import { websiteThemes } from '../support/website-themes';

/**
 * The clan page editor (Quản trị → Trang dòng họ), the clan page members read, the personal
 * account page and the guest page, on the Stitch screens. Reads of the fictional demo clan are
 * replayed (tests/fixtures/api-stitch/owner.json, member.json); every write is answered by the
 * test itself. Intercepted contracts only: not live backend evidence.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted contract tests require API mode; not live BE evidence.',
);

type Site = {
  id: number;
  clanId: number;
  slug: string;
  title: string;
  description: string;
  theme: string;
  visibility: string;
  isPublished: boolean;
  version: number;
};
const rec = recording('owner');
const recordedSite = (rec.reads['/clans/3/website']!.body as { data: Site }).data;
const recordedMe = (rec.reads['/users/me']!.body as { data: Record<string, unknown> }).data;

test('a clan owner can select a custom theme created by platform admin', async ({ page }) => {
  const custom = {
    ...websiteThemes[0]!,
    id: 7,
    code: 'CUSTOM_GARDEN',
    name: 'Mẫu mới của hệ thống',
    configuration: { ...websiteThemes[0]!.configuration, layout: 'GARDEN' },
  };
  const traffic = await serve(page, rec, {
    'GET /website-themes': answer(200, paged([...websiteThemes, custom], 50)),
    'PATCH /clans/3/website': answer(200, {
      ...recordedSite,
      theme: custom.code,
      themeConfiguration: custom.configuration,
      version: recordedSite.version + 1,
    }),
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Xem thử giao diện website' });
  await dialog.getByText('Mẫu mới của hệ thống', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Dùng mẫu này' }).click();
  await expect
    .poll(() => traffic.writes.filter((call) => call.path === '/clans/3/website').length)
    .toBe(1);
  expect(traffic.writes.at(-1)?.body).toMatchObject({
    theme: 'CUSTOM_GARDEN',
    version: recordedSite.version,
  });
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
});

/** The clan page as the server currently holds it; writes change it like the server would. */
function siteServer() {
  const state = { site: { ...recordedSite }, patches: [] as unknown[], commands: [] as unknown[] };
  const read: Handler = (route) => route.fulfill({ json: envelope(200, state.site) });
  return { state, read };
}

test('a save refused as stale keeps the draft, says why and publishes nothing', async ({
  page,
}) => {
  const server = siteServer();
  let refusals = 0;
  const traffic = await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'PATCH /clans/3/website': async (route, call) => {
      server.state.patches.push(call.body);
      if (refusals++ === 0) {
        // Someone else saved the page meanwhile.
        server.state.site = { ...server.state.site, version: server.state.site.version + 1 };
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'WEBSITE_VERSION_CONFLICT'),
        });
      }
      server.state.site = {
        ...server.state.site,
        ...(call.body as Partial<Site>),
        version: server.state.site.version + 1,
      };
      return route.fulfill({ json: envelope(200, server.state.site) });
    },
  });
  await signIn(page, rec);
  // The clan website is its own sidebar group (leader, 14/11): the page, then its editor.
  const sidebar = page.locator('aside.desktop-sidebar');
  await expect(sidebar.getByRole('button', { name: 'Website dòng họ' })).toBeVisible();
  const websiteLink = sidebar.getByRole('link', { name: 'Tùy chỉnh trang', exact: true });
  await expect(websiteLink).toBeHidden();
  await sidebar.getByRole('button', { name: 'Website dòng họ' }).click();
  await websiteLink.click();
  await expect(page).toHaveURL(/\/website\/edit$/);
  await expect(websiteLink).toHaveAttribute('aria-current', 'page');
  await expect(sidebar.getByRole('button', { name: 'Quản lý', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  for (const other of ['Trang dòng họ', 'Quản trị dòng họ']) {
    await expect(
      sidebar.getByRole('link', { name: other, exact: true, includeHidden: true }),
    ).not.toHaveAttribute('aria-current', 'page');
  }
  await expect(page.getByRole('navigation', { name: 'Chức năng quản trị' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Tùy chỉnh trang dòng họ' })).toBeVisible();
  const title = page.getByLabel(/^Tên trang/);
  await expect(title).toHaveValue(recordedSite.title);
  await title.fill('Bản mới chưa lưu vì xung đột');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  const problem = page.locator('.api-save-problem [role="alert"]');
  await expect(problem).toContainText('Dữ liệu vừa thay đổi');
  await expect(problem).toContainText('Nội dung bạn nhập vẫn giữ nguyên');
  await expect(title).toHaveValue('Bản mới chưa lưu vì xung đột');
  expect(server.state.patches).toEqual([
    {
      version: recordedSite.version,
      title: 'Bản mới chưa lưu vì xung đột',
      description: recordedSite.description,
      visibility: 'PRIVATE',
    },
  ]);
  await expect(page.getByText('Chưa lưu được · nội dung bạn nhập vẫn còn')).toBeVisible();
  // Nothing goes out to members while the draft is unsaved.
  await expect(page.getByRole('button', { name: 'Xuất bản cho thành viên' })).toBeDisabled();
  expect(traffic.writes.map((call) => call.path)).toEqual(['/clans/3/website']);
  await expectPlainWords(page, 'stale website save');
  await expectNoSideScroll(page);
  // Leaving with the draft asks first; staying keeps it.
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Bảng điều khiển' })
    .click();
  const leave = page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' });
  await expect(leave).toBeVisible();
  // The page's own sentence is not followed by a second "chưa được lưu".
  const said = (await leave.locator('#unsaved-changes-description').innerText()).match(
    /chưa (được )?lưu/g,
  );
  expect(said ?? []).toHaveLength(1);
  await leave.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page).toHaveURL(/\/website\/edit$/);
  await expect(title).toHaveValue('Bản mới chưa lưu vì xung đột');
  // The page was read again, so the next save carries the newer copy's number.
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thay đổi.')).toBeVisible();
  expect(server.state.patches[1]).toEqual({
    version: recordedSite.version + 1,
    title: 'Bản mới chưa lưu vì xung đột',
    description: recordedSite.description,
    visibility: 'PRIVATE',
  });
  await expect(page.locator('.api-save-problem')).toHaveCount(0);
  expect(traffic.misses).toEqual([]);
});

test('a page name too long for the scroll banner is refused before it is saved', async ({
  page,
}) => {
  const server = siteServer();
  const traffic = await serve(page, rec, { 'GET /clans/3/website': server.read });
  await signIn(page, rec);
  await go(page, '/website/edit');
  const title = page.getByLabel(/^Tên trang/);
  await expect(title).toHaveValue(recordedSite.title);
  const field = page.locator('label.field', { has: title });
  // Typing alone says nothing; leaving the field does.
  await title.fill('Gia phả '.repeat(11));
  await expect(field.locator('.field-error')).toHaveCount(0);
  await title.blur();
  await expect(field.locator('.field-error')).toHaveText(
    'Tên trang tối đa 80 ký tự để vừa cuộn thư đầu trang.',
  );
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(field.locator('.api-char-count')).toHaveText('87/80');
  await expect(field.locator('.api-char-count')).toHaveClass(/is-over/);
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await title.fill('');
  await expect(field.locator('.field-error')).toHaveText('Hãy đặt tên cho trang.');
  await title.fill('Gia phả họ Nguyễn làng Đông');
  await expect(field.locator('.field-error')).toHaveCount(0);
  await expect(field.locator('.api-char-count')).not.toHaveClass(/is-over/);
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('publishing needs an explicit acknowledgement and keeps the page inside the clan', async ({
  page,
}) => {
  const server = siteServer();
  const traffic = await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'POST /clans/3/website/publish': async (route, call) => {
      server.state.commands.push(call.body);
      server.state.site = {
        ...server.state.site,
        isPublished: true,
        version: server.state.site.version + 1,
      };
      await route.fulfill({ json: envelope(200, server.state.site) });
    },
  });
  await signIn(page, rec);
  // The editor's old address still opens it, at its new one.
  await go(page, '/administration/public-page');
  await expect(page).toHaveURL(/\/website\/edit$/);
  await expect(page.getByText('Chưa xuất bản', { exact: true })).toBeVisible();
  // Opening and leaving the dialog sends nothing.
  await page.getByRole('button', { name: 'Xuất bản cho thành viên' }).click();
  let dialog = page.getByRole('dialog', { name: 'Xuất bản trang dòng họ?', exact: true });
  await expect(dialog.getByRole('button', { name: 'Xuất bản', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Để sau' }).click();
  await expect(dialog).toHaveCount(0);
  expect(server.state.commands).toEqual([]);
  await page.getByRole('button', { name: 'Xuất bản cho thành viên' }).click();
  dialog = page.getByRole('dialog', { name: 'Xuất bản trang dòng họ?', exact: true });
  const publish = dialog.getByRole('button', { name: 'Xuất bản', exact: true });
  await expect(publish).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /Tôi hiểu trang hiển thị/ }).check();
  await publish.click();
  await expect(page.getByText(/Đã xuất bản trang dòng họ/)).toBeVisible();
  expect(server.state.commands).toEqual([
    { version: recordedSite.version, acknowledgeAudienceDisclosure: true },
  ]);
  await expect(page.getByRole('button', { name: 'Gỡ xuất bản' })).toBeVisible();
  await expect(page.getByText('Đang hiển thị cho thành viên').first()).toBeVisible();
  // The audience stays "inside the clan": nothing was sent to change it.
  await expect(page.locator('.api-website-status dd').last()).toHaveText('Nội bộ dòng họ');
  await expect(page.getByRole('radio', { name: /Công khai/ })).toBeDisabled();
  await expect(page.getByRole('radio', { name: /Bằng mã truy cập/ })).toBeDisabled();
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/website/publish',
  ]);
  await expectPlainWords(page, 'published website');
  expect(traffic.misses).toEqual([]);
});

test('account changes send only name and photo; an SMS that cannot go out is never called sent', async ({
  page,
}) => {
  let fullName = String(recordedMe.fullName);
  const profiles: unknown[] = [];
  const otps: unknown[] = [];
  const traffic = await serve(page, rec, {
    'GET /users/me': (route) => route.fulfill({ json: envelope(200, { ...recordedMe, fullName }) }),
    'PATCH /users/me': async (route, call) => {
      profiles.push(call.body);
      fullName = (call.body as { fullName: string }).fullName;
      await route.fulfill({ json: envelope(200, { ...recordedMe, fullName }) });
    },
    'POST /users/me/phone/otp': async (route, call) => {
      otps.push(call.body);
      // The real answer while no SMS provider is configured.
      await route.fulfill({ status: 503, json: envelope(503, null, 'SERVICE_UNAVAILABLE') });
    },
  });
  await signIn(page, rec);
  await go(page, '/account');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Tên tài khoản đã cập nhật');
  await page.getByRole('button', { name: 'Lưu thông tin' }).click();
  await expect(page.getByText('Đã lưu tên và ảnh đại diện.')).toBeVisible();
  expect(profiles).toEqual([{ fullName: 'Tên tài khoản đã cập nhật', avatarUrl: null }]);
  await expect(
    page.locator('aside.desktop-sidebar').getByText('Tên tài khoản đã cập nhật'),
  ).toBeVisible();
  // V6-12: letters are not a phone number; nothing is sent and the field says why.
  await page.getByRole('textbox', { name: /Số điện thoại/ }).fill('abc-không-phải-số');
  await expect(page.getByText('Số điện thoại gồm 10 chữ số', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi mã xác minh' })).toBeDisabled();
  await page.getByRole('textbox', { name: /Số điện thoại/ }).fill('0912345678');
  await page.getByRole('button', { name: 'Gửi mã xác minh' }).click();
  await expect(page.getByText('Dịch vụ gửi mã SMS hiện chưa kích hoạt')).toBeVisible();
  await expect(page.getByText(/chưa có mã nào được gửi/)).toBeVisible();
  expect(otps).toEqual([{ phone: '0912345678' }]);
  await expect(page.getByText(/Đã gửi mã tới/)).toHaveCount(0);
  await expect(page.getByPlaceholder('Mã gồm 6 số')).toHaveCount(0);
  await expectPlainWords(page, 'account');
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'PATCH /users/me',
    'POST /users/me/phone/otp',
  ]);
  expect(traffic.misses).toEqual([]);
});

test('a guest link to an unshared clan page says so plainly and shows nothing of the clan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ status: 503, json: envelope(503, null, 'WEBSITE_SHARING_UNAVAILABLE') }),
  );
  await page.goto(`/families/${recordedSite.slug}`);
  await expect(
    page.getByRole('heading', { name: 'Trang dòng họ chưa mở cho khách' }),
  ).toBeVisible();
  await expect(page.getByText(recordedSite.title, { exact: true })).toHaveCount(0);
  await expect(page.getByText(recordedSite.description)).toHaveCount(0);
  await expect(page.locator('a a')).toHaveCount(0);
  await expectPlainWords(page, 'guest website');
  await expectNoSideScroll(page);
});

/** A published clan page for the reader (the recorded clan had not published its page). */
const readerSite = {
  slug: 'ho-le-dinh-trinh-dien',
  title: 'Họ Lê Đình — Uống nước nhớ nguồn',
  description: [
    'Họ Lê Đình khởi nghiệp từ một làng ven sông.',
    'Mỗi năm vào ngày giỗ cụ tổ, con cháu lại về nhà thờ họ.',
    'Trang này là nơi cả họ cùng giữ gia phả.',
  ].join('\n\n'),
  theme: 'RONG_MAY',
};
const readerPosts = [
  {
    slug: 'thu-moi-gio-to',
    title: 'Thư mời dự lễ giỗ cụ tổ',
    excerpt: 'Mời con cháu về nhà thờ họ dự lễ.',
    publishedAt: '2026-10-20T03:19:34Z',
  },
  {
    slug: 'quy-khuyen-hoc',
    title: 'Quỹ khuyến học trao thưởng',
    excerpt: null,
    publishedAt: '2026-10-18T03:19:34Z',
  },
];
/** The next published events recorded on 22/10/2026 (three, all of them). */
const recordedUpcoming = Object.entries(recording('member').reads).find(([key]) =>
  key.startsWith('/clans/3/events?page=0&size=3&status=PUBLISHED'),
)![1].body;
const publishedPage = (posts: unknown[]): Record<string, Handler> => ({
  'GET /clans/3/website/content': answer(200, readerSite),
  'GET /clans/3/website/content/posts': answer(200, paged(posts, 10)),
  // Every upcoming read gets the recorded three: the home page asks for 3, the Sự kiện tab for 20.
  'GET /clans/3/events': (route) => route.fulfill({ json: recordedUpcoming }),
});
/** Whether a dragon beside the plaque is drawn, with which picture and which way it faces. */
const dragon = (page: Page, side: '::before' | '::after') =>
  page.locator('.api-clan-site-banner').evaluate((node, pseudo) => {
    const style = getComputedStyle(node, pseudo);
    return { display: style.display, image: style.backgroundImage, transform: style.transform };
  }, side);

test('a configured clan page only shows the trees and events the owner selected', async ({
  page,
}) => {
  const member = recording('member');
  await serve(page, member, {
    ...publishedPage(readerPosts),
    'GET /clans/3/website/content/selection': answer(200, {
      configured: true,
      version: 1,
      treeIds: [],
      eventIds: [],
      albumIds: [],
    }),
  });
  await signIn(page, member);
  await go(page, '/website?tab=tree');
  await expect(page.getByText('Chưa chọn phả đồ cho trang')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Mục trang dòng họ' })
    .getByRole('link', { name: 'Sự kiện' })
    .click();
  await expect(page.getByText('Chưa có sự kiện nào sắp diễn ra.')).toBeVisible();
});

test('a selected published event appears outside the upcoming window', async ({ page }) => {
  const member = recording('member');
  const traffic = await serve(page, member, {
    ...publishedPage(readerPosts),
    'GET /clans/3/website/content/selection': answer(200, {
      configured: true,
      version: 1,
      treeIds: [],
      eventIds: [1],
      albumIds: [],
    }),
  });
  await signIn(page, member);
  await go(page, '/website?tab=events');
  await expect(page.getByRole('heading', { name: 'Giỗ cụ Lê Đình Thuận' })).toBeVisible();
  expect(traffic.misses).toEqual([]);
});

test('a member can retry an album load failure inside the album section', async ({ page }) => {
  const member = recording('member');
  let failed = true;
  await serve(page, member, {
    ...publishedPage(readerPosts),
    'GET /clans/3/website/content/selection': answer(200, {
      configured: true,
      version: 1,
      treeIds: [],
      eventIds: [],
      albumIds: [77],
    }),
    'GET /clans/3/media-albums': (route) =>
      failed
        ? route.fulfill({ status: 500, json: envelope(500, null, 'INTERNAL_ERROR') })
        : route.fulfill({
            json: envelope(200, paged([{ id: 77, clanId: 3, name: 'Ảnh họp họ' }], 100)),
          }),
  });
  await signIn(page, member);
  await page.setViewportSize({ width: 1280, height: 720 });
  await go(page, '/website?tab=albums');
  const section = page.getByRole('region', { name: 'Album dòng họ', exact: true });
  await expect(section.getByRole('heading', { name: 'Album dòng họ', exact: true })).toBeVisible();
  const problem = section.locator('.workspace-problem');
  await expect(problem).toBeVisible();
  expect(
    await problem.evaluate((node) => {
      const site = node.closest('.api-clan-site')!.getBoundingClientRect();
      const content = node.getBoundingClientRect();
      return Math.min(content.left - site.left, site.right - content.right);
    }),
  ).toBeGreaterThanOrEqual(40);
  failed = false;
  await problem.getByRole('button', { name: 'Thử lại' }).click();
  await expect(section.getByRole('link', { name: /Ảnh họp họ/ })).toBeVisible();
});

test('a member reads the clan page laid out like a clan home page, with the next events and days left', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const member = recording('member');
  const artwork = new Map<string, number>();
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith('/assets/website-themes/')) artwork.set(pathname, response.status());
  });
  const traffic = await serve(page, member, publishedPage(readerPosts));
  await signIn(page, member);
  await go(page, '/website');
  const site = page.locator('.api-clan-site');
  // The page title is real text on the scroll plaque, between two dragons facing it.
  await expect(site.getByRole('heading', { level: 1 })).toHaveText(readerSite.title);
  await expect(site.locator('h1')).toHaveClass('api-clan-site-plaque');
  expect(await dragon(page, '::before')).toEqual({
    display: 'block',
    image: expect.stringContaining('/assets/website-themes/rong-may/rong-xanh.webp'),
    transform: expect.stringMatching(/^matrix\(-1, 0, 0, 1, /),
  });
  expect(await dragon(page, '::after')).toMatchObject({
    display: 'block',
    image: expect.stringContaining('/assets/website-themes/rong-may/rong-xanh.webp'),
  });
  const menu = page.getByRole('navigation', { name: 'Mục trang dòng họ' });
  await expect(menu.getByRole('link')).toHaveText([
    'Trang chủ',
    'Phả đồ',
    'Sự kiện',
    'Bài viết',
    'Album',
  ]);
  expect(
    await menu.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href'))),
  ).toEqual([
    '/website',
    '/website?tab=tree',
    '/website?tab=events',
    '/website?tab=posts',
    '/website?tab=albums',
  ]);
  await expect(menu.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Introduction, news and events follow in that order, each under its own heading.
  await expect(site.getByRole('heading', { level: 2 })).toHaveText([
    'Lời nói đầu',
    'Tin tức dòng họ',
    'Sự kiện sắp tới',
  ]);
  const intro = page.getByRole('region', { name: 'Lời nói đầu' });
  await expect(intro.locator('.api-clan-site-intro-text > p')).toHaveText(
    readerSite.description.split('\n\n'),
  );
  // The themed tree illustration replaces the generic temple photo on the introduction.
  await expect(intro.getByRole('img', { name: 'Minh họa cây cội nguồn' })).toBeVisible();
  await expect(intro.getByText('Ảnh minh họa', { exact: true })).toHaveCount(0);
  await expect(intro.getByRole('link', { name: 'Xem cây gia phả' })).toHaveAttribute(
    'href',
    '/website?tab=tree',
  );
  await expect(page.getByRole('link', { name: 'Chỉnh sửa trang' })).toHaveCount(0);
  // A member finds the page in the website group, lit, without the owner's editor.
  const sidebar = page.locator('aside.desktop-sidebar');
  await expect(sidebar.getByRole('link', { name: 'Trang dòng họ', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(sidebar.getByRole('link', { name: 'Tùy chỉnh trang', exact: true })).toHaveCount(0);
  // News cards carry the date, title, summary and "Đọc bài", and no empty picture box.
  const news = page.getByRole('region', { name: 'Tin tức dòng họ' });
  await expect(
    news.getByRole('link', {
      name: /20\/10\/2026.*Thư mời dự lễ giỗ cụ tổ.*Mời con cháu.*Đọc bài/,
    }),
  ).toHaveAttribute('href', '/website?post=thu-moi-gio-to');
  await expect(
    news.getByRole('link', { name: /Quỹ khuyến học trao thưởng.*Đọc bài/ }),
  ).toHaveAttribute('href', '/website?post=quy-khuyen-hoc');
  await expect(news.locator('img')).toHaveCount(0);
  // The next three published events (recorded on 22/10/2026), counted in calendar days.
  const events = page.getByRole('region', { name: 'Sự kiện sắp tới' });
  const rows = events.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  for (const [index, parts] of [
    ['Ngày giỗ', 'Giỗ cụ Lê Đình Thuận', 'Thứ Ba', '03/11/2026', '08:00 – 11:00', 'Còn 12 ngày'],
    ['Hoạt động dòng họ', 'Lễ khuyến học họ Lê Đình 2026', 'Thứ Ba', '17/11/2026', 'Còn 26 ngày'],
    ['Họp họ', 'Họp họ cuối năm', 'Thứ Bảy', '19/12/2026', '09:00 – 11:00', 'Còn 58 ngày'],
  ].entries())
    for (const part of parts) await expect(rows.nth(index)).toContainText(part);
  await expect(rows.first()).toContainText('Địa điểm: Nhà thờ họ Lê Đình');
  await expect(rows.nth(2)).not.toContainText('Địa điểm');
  await expect(rows.first().getByRole('link', { name: 'Giỗ cụ Lê Đình Thuận' })).toHaveAttribute(
    'href',
    '/events/1',
  );
  await expect(rows.first().locator('time')).toHaveAttribute('datetime', '2026-11-03T08:00:00');
  // Members get no fabricated lunar date and no unfinished banner text on the front page.
  await expect(events).not.toContainText('Nhằm');
  await expect(events).not.toContainText('đang hoàn thiện');
  await expect(events.getByRole('link', { name: 'Lịch sự kiện sắp tới' })).toHaveAttribute(
    'href',
    '/events',
  );
  const footer = site.locator('footer');
  await expect(footer).toContainText(readerSite.title);
  await expect(
    footer.getByRole('navigation', { name: 'Liên kết cuối trang dòng họ' }).getByRole('link'),
  ).toHaveText(['Phả đồ', 'Lịch sự kiện', 'Tin tức dòng họ', 'Lên đầu trang']);
  // The theme artwork and font are local files and all arrive, the red dragon on clouds that
  // opens the home page in the theme picker's preview included.
  await expect
    .poll(() => Object.fromEntries(artwork))
    .toEqual({
      '/assets/website-themes/fonts/dancing-script.ttf': 200,
      '/assets/website-themes/rong-phuong/hoi-van.svg': 200,
      '/assets/website-themes/rong-may/cuon-thu-do.svg': 200,
      '/assets/website-themes/rong-may/rong-xanh.webp': 200,
      '/assets/website-themes/rong-may/rong-do.webp': 200,
      '/assets/website-themes/rong-may/rong-tron.webp': 200,
      '/assets/website-themes/shared/banyan-engraving.png': 200,
    });
  await expectPlainWords(page, 'member clan page');
  await expectNoSideScroll(page);
  // The menu switches tabs directly inside the clan website shell (including embedded Phả đồ & Sự kiện).
  await menu.getByRole('link', { name: 'Phả đồ' }).click();
  await expect(page).toHaveURL(/\/website\?tab=tree$/);
  await expect(site.locator('.api-tree-person')).not.toHaveCount(0);
  await expect(site.getByLabel('Thống kê phả đồ')).toContainText('15 thành viên');
  await expectNoSideScroll(page);
  await menu.getByRole('link', { name: 'Sự kiện' }).click();
  await expect(page).toHaveURL(/\/website\?tab=events$/);
  await expect(site.getByRole('heading', { name: 'Lịch sự kiện dòng họ' })).toBeVisible();
  await menu.getByRole('link', { name: 'Trang chủ' }).click();
  await expect(page).toHaveURL(/\/website$/);
  // A narrow window keeps miniature twin dragons above the scroll and never scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await dragon(page, '::before')).display).toBe('block');
  expect((await dragon(page, '::after')).display).toBe('block');
  await expect(site.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoSideScroll(page);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
  // The editor and its address check stay the owner's: a member opening it asks nothing.
  await go(page, '/website/edit');
  await expect(page.getByRole('heading', { name: 'Khu vực dành cho chủ dòng họ' })).toBeVisible();
  expect(traffic.calls.filter((call) => call.path.endsWith('/suggest-slug'))).toEqual([]);
});

test('the clan website tree keeps its settings around a profile and starts the kinship lookup from it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const member = recording('member');
  const traffic = await serve(page, member, publishedPage(readerPosts));
  await signIn(page, member);
  await go(page, '/website?tab=tree');
  const site = page.locator('.api-clan-site');
  await expect(site.locator('.api-tree-person')).not.toHaveCount(0);
  // Married-in spouses hidden, then a bloodline member (Lê Đình Hòa, #9) opened from the diagram.
  const hideSpouses = site.getByRole('checkbox', { name: /Ẩn hôn phối/ });
  await hideSpouses.check();
  const hoa = site.locator('.api-tree-person[data-person-id="9"]');
  await hoa.click();
  await expect(page).toHaveURL(/\/website\?tab=tree&member=9$/);
  const profile = site.locator('.api-clan-member-view');
  await expect(profile.getByRole('heading', { name: 'Lê Đình Hòa' })).toBeVisible();
  // Back on the tree, the reader's filter is still on.
  await profile.getByRole('button', { name: 'Quay lại phả đồ' }).click();
  await expect(page).toHaveURL(/\/website\?tab=tree$/);
  await expect(hideSpouses).toBeChecked();
  // "Tra xưng hô từ người này" returns to the tree with that member already chosen as Người 1.
  await hoa.click();
  await profile.getByRole('button', { name: 'Tra xưng hô từ người này' }).click();
  await expect(page).toHaveURL(/\/website\?tab=tree$/);
  const lookup = site.getByRole('region', { name: 'Tra cứu nhanh quan hệ xưng hô' });
  await expect(lookup).toBeVisible();
  await expect(lookup.getByLabel('Chọn người thứ nhất')).toHaveValue('9');
  await expect(hideSpouses).toBeChecked();
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('the clan website counts every tree like the dashboard and lists every upcoming event', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const member = recording('member');
  const trees = member.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
    data: { content: { id: number; name: string }[] };
  };
  const search = member.reads['/family-trees/3/members/search?page=0&size=1']!.body as {
    data: Record<string, unknown>;
  };
  const recordedEvents = Object.entries(member.reads).find(([key]) =>
    key.startsWith('/clans/3/events?page=0&size=3&status=PUBLISHED'),
  )![1].body as { data: { content: Record<string, unknown>[] } };
  // A second tree of the clan with its own 27 profiles.
  const secondTree = { ...trees.data.content[0]!, id: 4, name: 'Gia phả họ Lê Đình — chi thứ' };
  // Five published events ahead, more than the three the home page shows.
  const ahead = Array.from({ length: 5 }, (_, index) => ({
    ...recordedEvents.data.content[0]!,
    id: 40 + index,
    name: `Sự kiện sắp tới số ${index + 1}`,
    startTime: `2026-12-${String(10 + index).padStart(2, '0')}T08:00:00`,
    endTime: `2026-12-${String(10 + index).padStart(2, '0')}T10:00:00`,
  }));
  const traffic = await serve(page, member, {
    ...publishedPage(readerPosts),
    'GET /family-trees?clanId=3&page=0&size=50': answer(200, {
      ...trees.data,
      content: [...trees.data.content, secondTree],
      totalElements: 2,
    }),
    'GET /family-trees/4/members/search': answer(200, {
      ...search.data,
      totalElements: 27,
      scopedTotalElements: 27,
    }),
    'GET /clans/3/events': (route, call) => {
      const size = Number(call.query.get('size') ?? 12);
      return route.fulfill({
        json: envelope(200, {
          ...paged(ahead.slice(0, size), size),
          totalElements: ahead.length,
          totalPages: Math.ceil(ahead.length / size),
          last: size >= ahead.length,
        }),
      });
    },
  });
  await signIn(page, member);
  await go(page, '/website');
  // Members across both trees (15 + 27), the same total the dashboard gives.
  const numbers = page.getByRole('region', { name: 'Tổng quan dòng họ' });
  await expect(numbers.getByRole('link', { name: /Thành viên/ })).toContainText('42');
  await expect(numbers.getByRole('link', { name: /Sự kiện sắp tới/ })).toContainText('5');
  // The home page keeps the next three; the Sự kiện tab lists all five it counted.
  await expect(
    page.getByRole('region', { name: 'Sự kiện sắp tới' }).getByRole('listitem'),
  ).toHaveCount(3);
  await page
    .getByRole('navigation', { name: 'Mục trang dòng họ' })
    .getByRole('link', { name: 'Sự kiện' })
    .click();
  const calendar = page.getByRole('region', { name: 'Lịch sự kiện dòng họ' });
  await expect(calendar.getByRole('listitem')).toHaveCount(5);
  await expect(calendar).toContainText('Sự kiện sắp tới số 5');
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('the clan page goes full screen on its own, keeps it while a post is read, and leaves it every way', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const member = recording('member');
  const post = readerPosts[0]!;
  const traffic = await serve(page, member, {
    ...publishedPage(readerPosts),
    [`GET /clans/3/website/content/posts/${post.slug}`]: answer(200, {
      ...post,
      content: 'Mời con cháu về nhà thờ họ dự lễ giỗ cụ tổ.',
    }),
  });
  await signIn(page, member);
  await go(page, '/website');
  const sidebar = page.locator('aside.desktop-sidebar');
  const stage = page.locator('.api-site-stage');
  const enter = page.getByRole('button', { name: 'Xem toàn màn hình' });
  const leave = page.getByRole('button', { name: 'Thoát toàn màn hình' });
  const browserFullScreen = () => page.evaluate(() => document.fullscreenElement?.tagName ?? null);
  const coversWindow = async () => {
    await expect(leave).toBeVisible();
    await expect(sidebar).toBeHidden();
    expect(await stage.boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  };
  const isOff = async () => {
    await expect(enter).toBeVisible();
    await expect(sidebar).toBeVisible();
    await expect.poll(browserFullScreen).toBeNull();
  };
  // Off: the switch sits above the page, inside the app frame.
  await expect(page.getByRole('heading', { level: 1, name: readerSite.title })).toBeVisible();
  await isOff();
  // On: the page alone covers the window and the browser goes full screen; the app frame under
  // it leaves sight and the keyboard.
  await enter.click();
  await coversWindow();
  await expect.poll(browserFullScreen).toBe('HTML');
  await expect(page.getByText('Đang xem toàn màn hình. Nhấn Esc để thoát.')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Đường dẫn trang' })).toBeHidden();
  await expectPlainWords(page, 'clan page full screen');
  // Switching clan menu tabs stays inside the full-screen stage with the exit bar visible.
  const clanNav = page.getByRole('navigation', { name: 'Mục trang dòng họ' });
  await clanNav.getByRole('link', { name: 'Sự kiện' }).click();
  await expect(page.getByRole('heading', { name: 'Lịch sự kiện dòng họ' })).toBeInViewport();
  await expect(leave).toBeInViewport();
  await coversWindow();
  // A post opens from its top inside the full screen, and the way back stays in it.
  await clanNav.getByRole('link', { name: 'Bài viết' }).click();
  await coversWindow();
  await page.getByRole('link', { name: new RegExp(post.title) }).click();
  await expect(page.getByRole('heading', { level: 1, name: post.title })).toBeInViewport();
  expect(await stage.evaluate((node) => node.scrollTop)).toBe(0);
  await coversWindow();
  await page.getByRole('link', { name: 'Trang dòng họ', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: readerSite.title })).toBeInViewport();
  await coversWindow();
  // Esc leaves, and so does the switch.
  await page.keyboard.press('Escape');
  await isOff();
  await enter.click();
  await expect.poll(browserFullScreen).toBe('HTML');
  await leave.click();
  await isOff();
  // Leaving the browser's full screen by its own control leaves the page's too.
  await enter.click();
  await expect.poll(browserFullScreen).toBe('HTML');
  await page.evaluate(() => document.exitFullscreen());
  await isOff();
  // Another screen ends it and gives the browser's full screen back.
  await enter.click();
  await expect.poll(browserFullScreen).toBe('HTML');
  await go(page, '/dashboard');
  await expect(sidebar).toBeVisible();
  await expect.poll(browserFullScreen).toBeNull();
  // Where the browser refuses its full screen, the page still covers the window.
  await go(page, '/website');
  await page.evaluate(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('refused'));
  });
  await enter.click();
  await coversWindow();
  expect(await browserFullScreen()).toBeNull();
  await page.keyboard.press('Escape');
  await isOff();
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('the owner edits from the clan page; empty news and events say so, and a failed events read retries', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  let events: 'fail' | 'none' = 'fail';
  const traffic = await serve(page, rec, {
    ...publishedPage([]),
    'GET /clans/3/events': (route) =>
      events === 'fail'
        ? route.fulfill({ status: 500, json: envelope(500, null, 'INTERNAL_SERVER_ERROR') })
        : route.fulfill({ json: envelope(200, paged([], 3)) }),
  });
  await signIn(page, rec);
  await go(page, '/website');
  await expect(page.getByRole('heading', { level: 1, name: readerSite.title })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Lời nói đầu' })
      .getByRole('link', { name: 'Chỉnh sửa trang' }),
  ).toHaveAttribute('href', '/website/edit');
  const news = page.getByRole('region', { name: 'Tin tức dòng họ' });
  await expect(news.getByText('Chưa có bài viết nào')).toBeVisible();
  // The advice names the place as the sidebar writes it.
  await expect(
    page.locator('aside.desktop-sidebar').getByRole('link', { name: 'Tùy chỉnh trang' }),
  ).toHaveAttribute('href', '/website/edit');
  await expect(
    news.getByText('Vào “Tùy chỉnh trang”, mục Bài viết, để đăng bài đầu tiên.'),
  ).toBeVisible();
  const calendar = page.getByRole('region', { name: 'Sự kiện sắp tới' });
  const problem = calendar.getByRole('alert');
  await expect(problem).toContainText('Chưa tải được sự kiện');
  await expectPlainWords(page, 'clan page events failed');
  events = 'none';
  await problem.getByRole('button', { name: 'Thử lại' }).click();
  await expect(calendar.getByText('Chưa có sự kiện nào sắp diễn ra.')).toBeVisible();
  await expect(calendar.getByRole('alert')).toHaveCount(0);
  await expect(calendar.getByRole('listitem')).toHaveCount(0);
  await expect(calendar.getByText(/Ngày âm lịch/)).toHaveCount(0);
  await expect(calendar.getByRole('link', { name: 'Lịch sự kiện sắp tới' })).toBeVisible();
  // Only published events are asked for, three at most.
  const reads = traffic.calls.filter((call) => call.path === '/clans/3/events');
  expect(reads.at(-1)?.query.get('status')).toBe('PUBLISHED');
  expect(reads.at(-1)?.query.get('size')).toBe('3');
  await expectNoSideScroll(page);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('a new clan page checks its address once typing pauses, offers free ones, and a failed check never blocks creating', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // From the clan name, as the form fills it in.
  const initial = 'dong-ho-le-dinh-khong-gian-trinh-dien';
  const asked: string[] = [];
  const posted: { slug: string }[] = [];
  let created: Site | null = null;
  const reply = (route: Parameters<Handler>[0], baseSlug: string, suggestions: string[]) =>
    route.fulfill({
      json: envelope(200, { baseSlug, available: suggestions[0] === baseSlug, suggestions }),
    });
  const traffic = await serve(page, rec, {
    // No clan page yet, until it is created.
    'GET /clans/3/website': (route) =>
      created
        ? route.fulfill({ json: envelope(200, created) })
        : route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') }),
    'GET /clans/3/website/suggest-slug': (route, call) => {
      const slug = call.query.get('desiredSlug') ?? '';
      asked.push(slug);
      const times = asked.filter((value) => value === slug).length;
      if (slug === 'ho-tran')
        return reply(route, slug, ['ho-tran-ho-le-dinh', 'ho-tran-1', 'ho-tran-2', 'ho-tran-3']);
      if (slug === 'da-chuyen-quyen')
        return route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') });
      // Offline for the first two checks, then someone else has taken it.
      if (slug === 'mat-mang')
        return times <= 2
          ? route.abort('internetdisconnected')
          : reply(route, slug, ['mat-mang-2']);
      return reply(route, slug, [slug, `${slug}-1`]);
    },
    'POST /clans/3/website': (route, call) => {
      const body = call.body as { slug: string; title: string; description: string };
      posted.push(body);
      if (body.slug === 'mat-mang')
        return route.fulfill({ status: 409, json: envelope(409, null, 'WEBSITE_SLUG_CONFLICT') });
      created = { ...recordedSite, ...body, visibility: 'PRIVATE', isPublished: false, version: 0 };
      return route.fulfill({ status: 201, json: envelope(201, created) });
    },
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  await expect(page.getByRole('heading', { name: 'Tạo trang dòng họ' })).toBeVisible();
  const address = page.getByLabel('Địa chỉ trang');
  const status = page.locator('.api-slug-status');
  const create = page.getByRole('button', { name: 'Tạo trang dòng họ' });
  const offers = page.getByRole('group', { name: 'Gợi ý đường dẫn còn trống' });
  // The address from the clan name is checked at once.
  await expect(address).toHaveValue(initial);
  await expect(status).toHaveText('Đường dẫn còn trống.');
  await expect(address).toHaveAccessibleDescription('Đường dẫn còn trống.');
  await expect(address).toHaveAttribute('aria-invalid', 'false');
  // Typing asks once, after the pause, never for the letters in between. (The first check may
  // run twice under the dev server's double mount, so it is left out of the counts.)
  const typed = () => asked.filter((value) => value !== initial);
  await address.fill('');
  await address.pressSequentially('ho-tran', { delay: 60 });
  await expect(status).toHaveText('Đã có trang dùng đường dẫn này. Bấm một gợi ý để dùng:');
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await expect(offers.getByRole('button')).toHaveText([
    'ho-tran-ho-le-dinh',
    'ho-tran-1',
    'ho-tran-2',
  ]);
  expect(asked[0]).toBe(initial);
  expect(typed()).toEqual(['ho-tran']);
  // One click fills it in and goes back to the field.
  await offers.getByRole('button', { name: 'ho-tran-1', exact: true }).click();
  await expect(address).toHaveValue('ho-tran-1');
  await expect(address).toBeFocused();
  await expect(status).toHaveText('Đường dẫn còn trống.');
  await expect(offers).toHaveCount(0);
  // An address the page refuses is never sent; the field says why on creating.
  await address.fill('ab');
  await expect(status).toBeHidden();
  await create.click();
  await expect(page.getByText('Địa chỉ cần ít nhất 3 ký tự.')).toBeVisible();
  // Someone who is no longer the owner is told so.
  await address.fill('da-chuyen-quyen');
  await expect(status).toHaveText('Chỉ chủ dòng họ mới kiểm tra được đường dẫn.');
  // Offline: the check can be tried again, and creating is still allowed.
  await address.fill('mat-mang');
  await expect(status).toHaveText('Chưa kiểm tra được đường dẫn. Bạn vẫn có thể tạo trang.');
  await page.getByRole('button', { name: 'Kiểm tra lại' }).click();
  await expect.poll(() => asked.filter((value) => value === 'mat-mang').length).toBe(2);
  await expect(status).toHaveText('Chưa kiểm tra được đường dẫn. Bạn vẫn có thể tạo trang.');
  await expect(address).toHaveAttribute('aria-invalid', 'false');
  await expectPlainWords(page, 'address check offline');
  await create.click();
  // Taken meanwhile: the refusal shows as before, and free addresses are offered again.
  const refusal = page.locator('.workspace-problem');
  await expect(refusal).toContainText('Đường dẫn website đã được dùng. Hãy chọn đường dẫn khác.');
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await expect(offers.getByRole('button')).toHaveText(['mat-mang-2']);
  await offers.getByRole('button', { name: 'mat-mang-2', exact: true }).click();
  await expect(refusal).toHaveCount(0);
  await expect(status).toHaveText('Đường dẫn còn trống.');
  await expectNoSideScroll(page);
  await create.click();
  await expect(page.getByRole('button', { name: 'Xuất bản cho thành viên' })).toBeVisible();
  expect(posted.map((body) => body.slug)).toEqual(['mat-mang', 'mat-mang-2']);
  expect(typed()).toEqual([
    'ho-tran',
    'ho-tran-1',
    'da-chuyen-quyen',
    'mat-mang',
    'mat-mang',
    'mat-mang',
    'mat-mang-2',
  ]);
  // Only the address goes out, in the one query field the server accepts.
  for (const call of traffic.calls.filter((item) => item.path.endsWith('/suggest-slug')))
    expect([...call.query.keys()]).toEqual(['desiredSlug']);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('the old-court lacquer theme moves like the live frame, stands still for reduced motion and stays preview-only until BE activates CO_TRANG', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const artwork = new Map<string, number>();
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith('/assets/website-themes/co-trang/'))
      artwork.set(pathname, response.status());
  });
  const traffic = await serve(page, rec, {
    'GET /website-themes': answer(200, paged(websiteThemes, 50)),
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
  const appearance = page.getByRole('dialog', { name: 'Xem thử giao diện website' });
  const themes = appearance.getByRole('group', { name: 'Mẫu giao diện' });
  await expect(themes.getByRole('radio')).toHaveCount(6);
  await themes.getByText('Cổ trang sơn son', { exact: true }).click();
  await expect(themes.getByRole('radio', { name: /Cổ trang sơn son/ })).toBeChecked();
  await expect(themes.locator('label.is-selected')).toHaveCount(1);
  await expect(themes.locator('label.is-selected')).toContainText('Cổ trang sơn son');
  // The large preview follows: the frame's dark lacquer, the title as gold script text.
  const preview = appearance.locator('.api-site-appearance-layout .api-site-preview');
  await expect(preview).toHaveCSS('background-color', 'rgb(42, 10, 16)');
  const title = preview.locator('.api-site-preview-hero h3');
  await expect(title).toHaveText(recordedSite.title);
  await expect(title).toHaveCSS('font-family', /^"?Dancing Script"?,/);
  // Lanterns and pendant swing, dragons float, clouds drift, the branch sways, the title shines,
  // the sheen sweeps and petals fall.
  const moving = () =>
    preview.evaluate((element) =>
      [
        ...new Set(
          element
            .getAnimations({ subtree: true })
            .map((animation) => (animation as CSSAnimation).animationName),
        ),
      ].sort(),
    );
  await expect
    .poll(moving)
    .toEqual([
      'co-trang-branch',
      'co-trang-cloud-right',
      'co-trang-fall',
      'co-trang-float',
      'co-trang-lantern',
      'co-trang-sheen',
      'co-trang-shimmer',
    ]);
  const lantern = () =>
    preview
      .locator('.api-site-preview-hero h3')
      .evaluate((title) => getComputedStyle(title, '::before').backgroundImage);
  expect(await lantern()).toContain('/assets/website-themes/co-trang/den-long.webp');
  // The drawings are local files and all arrive.
  await expect
    .poll(() => Object.fromEntries(artwork))
    .toEqual({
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
    });
  await appearance.screenshot({ path: test.info().outputPath('website-appearance-co-trang.png') });
  // A reader who asks for less motion gets the same page standing still.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(moving).toEqual([]);
  expect(await lantern()).toContain('/assets/website-themes/co-trang/den-long.webp');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(moving).toContain('co-trang-fall');
  await expect(appearance.getByRole('button', { name: 'Dùng mẫu này' })).toBeDisabled();
  await expect(appearance.getByText(/chế độ xem trước/)).toBeVisible();
  await appearance.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await expect(appearance).toHaveCount(0);
  expect(traffic.misses).toEqual([]);
  expect(traffic.writes).toEqual([]);
});

test('the owner picks a theme the server offers and the clan page is then drawn in it', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const server = siteServer();
  const offered = [
    ...websiteThemes,
    // A theme whose layout this app cannot draw yet is left out, not shown as another one. (A
    // platform theme with a layout the app knows is offered: see the CUSTOM_GARDEN test.)
    {
      ...websiteThemes[1]!,
      id: 9,
      code: 'NEON',
      name: 'Đèn neon',
      configuration: { ...websiteThemes[1]!.configuration, layout: 'NEON' },
    },
  ];
  const traffic = await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'GET /website-themes': answer(200, paged(offered, 50)),
    'PATCH /clans/3/website': async (route, call) => {
      server.state.patches.push(call.body);
      const body = call.body as { theme: string };
      server.state.site = {
        ...server.state.site,
        theme: body.theme,
        version: server.state.site.version + 1,
      };
      return route.fulfill({ json: envelope(200, server.state.site) });
    },
    'GET /clans/3/website/content': (route) =>
      route.fulfill({
        json: envelope(200, { ...readerSite, theme: server.state.site.theme }),
      }),
    'GET /clans/3/website/content/posts': answer(200, paged(readerPosts, 10)),
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
  const appearance = page.getByRole('dialog', { name: 'Xem thử giao diện website' });
  const themes = appearance.getByRole('group', { name: 'Mẫu giao diện' });
  // The server's five active themes plus the interactive Cổ trang preview; unknown NEON is left out.
  await expect(themes.getByRole('radio')).toHaveCount(6);
  await expect(themes).not.toContainText('Đèn neon');
  await expect(themes.getByRole('radio', { name: /Mặc định/ })).toBeChecked();
  await expect(themes.locator('label.is-selected')).toContainText('Đang dùng');
  const use = appearance.getByRole('button', { name: 'Dùng mẫu này' });
  await expect(use).toBeDisabled();
  await expect(appearance.getByText('Trang dòng họ đang dùng mẫu này.')).toBeVisible();

  await themes.getByText('Rồng phượng', { exact: true }).click();
  await expect(use).toBeEnabled();
  await use.click();
  // Using a theme closes the dialog and says so on the page, so "Đóng" is not needed (Duy).
  await expect(appearance).toHaveCount(0);
  await expect(page.getByText('Đã đổi trang dòng họ sang mẫu “Rồng phượng”.')).toBeVisible();
  expect(server.state.patches).toEqual([{ version: recordedSite.version, theme: 'RONG_PHUONG' }]);
  await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
  await expect(themes.locator('label.is-selected')).toContainText('Rồng phượng');
  await expect(themes.locator('label.is-selected')).toContainText('Đang dùng');
  await expect(use).toBeDisabled();
  await appearance.getByRole('button', { name: 'Đóng', exact: true }).last().click();

  // Members now read the same full page, recoloured: title on the scroll, menu, photo and intro,
  // news that open, next events, footer — only the theme's dragons, plaque and colours change.
  await go(page, '/website');
  const themed = page.locator('.api-clan-site.is-look-rong-phuong');
  await expect(themed).toBeVisible();
  await expect(themed.getByRole('heading', { level: 1 })).toHaveText(readerSite.title);
  expect(
    await themed
      .locator('.api-clan-site-plaque')
      .evaluate((node) => getComputedStyle(node).borderImageSource),
  ).toContain('/assets/website-themes/rong-phuong/cuon-thu.svg');
  await expect(themed.getByRole('navigation', { name: 'Mục trang dòng họ' })).toBeVisible();
  await expect(themed.getByRole('img', { name: 'Minh họa cây cội nguồn' })).toBeVisible();
  await expect(themed.locator('.api-clan-site-intro-text p')).toHaveCount(3);
  await expect(themed.getByRole('heading', { name: 'Tin tức dòng họ' })).toBeVisible();
  await expect(themed.getByRole('heading', { name: 'Sự kiện sắp tới' })).toBeVisible();
  await expect(themed.locator('.api-clan-site-foot')).toBeVisible();
  const firstPost = themed.getByRole('link', { name: /Thư mời dự lễ giỗ cụ tổ/ });
  await expect(firstPost).toHaveAttribute('href', '/website?post=thu-moi-gio-to');
  await expect(themed.getByRole('link', { name: 'Chỉnh sửa trang' })).toBeVisible();
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'themed clan page');
  await page.screenshot({ path: testInfo.outputPath('website-themed-rong-phuong.png') });
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('switching themes back and forth keeps the page whole: long intro, every post, the right look each time', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const server = siteServer();
  const intro = [
    'Đoạn mở đầu ngắn gọn về dòng họ.',
    `Đoạn hai có một đường dẫn rất dài https://vietlineage.example/${'duong-dan-'.repeat(30)} và chữ <b>lạ</b> & "trích".`,
    'Đoạn cuối: con cháu giữ gia phả.',
  ].join('\n\n');
  const posts = Array.from({ length: 5 }, (_, index) => ({
    slug: `bai-${index + 1}`,
    title: index === 0 ? '<script>alert(1)</script> & “ngoặc kép”' : `Bài số ${index + 1}`,
    excerpt: null,
    publishedAt: index === 1 ? null : '2026-10-20T03:19:34Z',
  }));
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  const traffic = await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'GET /website-themes': answer(200, paged(websiteThemes, 50)),
    'PATCH /clans/3/website': async (route, call) => {
      server.state.patches.push(call.body);
      const body = call.body as { theme: string; version: number };
      server.state.site = {
        ...server.state.site,
        theme: body.theme,
        version: server.state.site.version + 1,
      };
      return route.fulfill({ json: envelope(200, server.state.site) });
    },
    'GET /clans/3/website/content': (route) =>
      route.fulfill({
        json: envelope(200, { ...readerSite, description: intro, theme: server.state.site.theme }),
      }),
    'GET /clans/3/website/content/posts': answer(200, paged(posts, 10)),
  });
  await signIn(page, rec);
  const looks: Record<string, string> = {
    'Mặc định': 'default',
    'Truyền thống': 'heritage',
    'Rồng phượng': 'rong-phuong',
  };
  const choose = async (name: string) => {
    await go(page, '/website/edit');
    await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
    const appearance = page.getByRole('dialog', { name: 'Xem thử giao diện website' });
    await appearance
      .getByRole('group', { name: 'Mẫu giao diện' })
      .getByText(name, { exact: true })
      .click();
    await appearance.getByRole('button', { name: 'Dùng mẫu này' }).click();
    await expect(appearance).toHaveCount(0);
    await expect(page.getByText(`Đã đổi trang dòng họ sang mẫu “${name}”.`)).toBeVisible();
    // The editor's own live preview follows the theme now in use.
    await expect(page.locator('.public-editor-preview-scroll')).toHaveClass(
      new RegExp(`is-${looks[name]}`),
    );
    await go(page, '/website');
  };

  for (const name of ['Rồng phượng', 'Truyền thống']) {
    await choose(name);
    const themed = page.locator(`.api-clan-site.is-look-${looks[name]}`);
    await expect(themed).toBeVisible();
    // The same full page in every theme: the whole intro, link and odd characters included.
    const whole = themed.locator('.api-clan-site-intro-text');
    await expect(whole.locator('p')).toHaveCount(3);
    await expect(whole).toContainText('Đoạn cuối: con cháu giữ gia phả.');
    await expect(whole).toContainText('<b>lạ</b> & "trích"');
    await expect(themed.getByRole('img', { name: 'Minh họa cây cội nguồn' })).toBeVisible();
    // Every post is listed and opens; odd titles are shown as words; an undated post says so.
    await expect(themed.locator('.api-clan-site-post')).toHaveCount(5);
    await expect(
      themed.getByRole('link', { name: /<script>alert\(1\)<\/script>/ }),
    ).toHaveAttribute('href', '/website?post=bai-1');
    await expect(themed.locator('.api-clan-site-post').nth(1)).toContainText('Bài viết');
    await expectNoSideScroll(page);
    expect(
      await themed.evaluate(
        (node) =>
          [...node.querySelectorAll<HTMLElement>('p, strong, h3')].filter(
            (el) => el.scrollWidth > el.clientWidth + 2,
          ).length,
      ),
    ).toBe(0);
  }
  // Back to DEFAULT: renders its own distinct classic ivory-jade look (separate from RONG_MAY).
  await choose('Mặc định');
  await expect(page.locator('.api-clan-site.is-look-default')).toBeVisible();
  await expect(page.locator('.api-clan-site .api-clan-site-intro-text p')).toHaveCount(3);
  await expectNoSideScroll(page);
  expect(server.state.patches).toEqual([
    { version: recordedSite.version, theme: 'RONG_PHUONG' },
    { version: recordedSite.version + 1, theme: 'HERITAGE' },
    { version: recordedSite.version + 2, theme: 'DEFAULT' },
  ]);
  expect(dialogs).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('a theme change that fails says so, reloads the page and never pretends it was saved', async ({
  page,
}) => {
  const server = siteServer();
  let mode: 'stale' | 'switched-off' | 'ok' = 'stale';
  let themesDown = true;
  const traffic = await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'GET /website-themes': (route) => {
      return themesDown
        ? route.fulfill({ status: 500, json: envelope(500, null, 'INTERNAL_ERROR') })
        : route.fulfill({ json: envelope(200, paged(websiteThemes, 50)) });
    },
    'PATCH /clans/3/website': async (route, call) => {
      server.state.patches.push(call.body);
      if (mode === 'stale') {
        // Someone else saved meanwhile: the server holds a newer copy.
        server.state.site = { ...server.state.site, version: server.state.site.version + 1 };
        return route.fulfill({
          status: 409,
          json: envelope(409, null, 'WEBSITE_VERSION_CONFLICT'),
        });
      }
      if (mode === 'switched-off')
        return route.fulfill({ status: 400, json: envelope(400, null, 'WEBSITE_INVALID') });
      const body = call.body as { theme: string };
      server.state.site = {
        ...server.state.site,
        theme: body.theme,
        version: server.state.site.version + 1,
      };
      return route.fulfill({ json: envelope(200, server.state.site) });
    },
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  await page.getByRole('button', { name: 'Xem thử giao diện', exact: true }).click();
  const appearance = page.getByRole('dialog', { name: 'Xem thử giao diện website' });
  const themes = appearance.getByRole('group', { name: 'Mẫu giao diện' });
  const use = appearance.getByRole('button', { name: 'Dùng mẫu này' });
  // The list could not be read: every look is a preview only, and that is said plainly.
  await expect(appearance.getByText(/Chưa đọc được các mẫu của hệ thống/)).toBeVisible();
  await expect(use).toBeDisabled();
  await themes.getByText('Rồng phượng', { exact: true }).click();
  await expect(use).toBeDisabled();
  await expect(appearance.getByText(/Chưa đọc được danh sách mẫu/)).toBeVisible();
  themesDown = false;
  await appearance.getByRole('button', { name: /Thử lại/ }).click();
  await expect(themes.getByRole('radio')).toHaveCount(6);

  // A stale copy: refused and explained; the page is read again, the next try sends the new version.
  await themes.getByText('Rồng phượng', { exact: true }).click();
  await use.click();
  await expect(appearance.getByText(/Chưa đổi được mẫu/)).toBeVisible();
  await expect(appearance.getByText(/Đã đổi trang dòng họ/)).toHaveCount(0);
  await expect(themes.locator('label.is-selected')).not.toContainText('Đang dùng');
  // A theme switched off meanwhile: refused the same way.
  mode = 'switched-off';
  await use.click();
  await expect(appearance.getByText(/Chưa đổi được mẫu/)).toBeVisible();
  mode = 'ok';
  await use.click();
  // A refusal keeps the dialog open (above); success closes it and the page says so.
  await expect(appearance).toHaveCount(0);
  await expect(page.getByText('Đã đổi trang dòng họ sang mẫu “Rồng phượng”.')).toBeVisible();
  expect(server.state.patches).toEqual([
    { version: recordedSite.version, theme: 'RONG_PHUONG' },
    { version: recordedSite.version + 1, theme: 'RONG_PHUONG' },
    { version: recordedSite.version + 1, theme: 'RONG_PHUONG' },
  ]);
  expect(traffic.misses).toEqual([]);
});

test('public guests see only shared events and albums on the clan page', async ({ page }) => {
  const agenda = 'Họp tại nhà thờ\n8 giờ: dâng hương\n9 giờ: bàn việc họ';
  const albumNote = 'Kỷ niệm năm 2026\nẢnh do bác Hai chụp';
  await page.route('**/api/v1/public/clan-websites/le12**', (route) => {
    const { pathname } = new URL(route.request().url());
    const base = '/api/v1/public/clan-websites/le12';
    if (pathname === base)
      return route.fulfill({
        json: envelope(200, {
          slug: 'le12',
          title: 'Dòng họ Lê',
          description: 'Lời giới thiệu',
          theme: 'DEFAULT',
        }),
      });
    if (pathname === `${base}/posts`) return route.fulfill({ json: envelope(200, paged([], 10)) });
    if (pathname === `${base}/events`)
      return route.fulfill({
        json: envelope(200, [
          {
            id: 4,
            name: 'Ngày họp họ',
            description: agenda,
            type: 'CLAN_MEETING',
            startTime: '2026-12-20T09:00:00',
            endTime: null,
            timeZone: 'Asia/Ho_Chi_Minh',
          },
        ]),
      });
    if (pathname === `${base}/albums`)
      return route.fulfill({
        json: envelope(200, [
          {
            id: 7,
            name: 'Ảnh họp họ',
            description: 'Kỷ niệm năm 2026',
          },
        ]),
      });
    if (pathname === `${base}/albums/7`)
      return route.fulfill({
        json: envelope(200, {
          id: 7,
          name: 'Ảnh họp họ',
          description: albumNote,
          images: { content: [{ id: 9, caption: 'Nhà thờ họ', url: null }], last: true },
        }),
      });
    return route.fulfill({ status: 404, json: envelope(404, null, 'UNEXPECTED_TEST_REQUEST') });
  });
  await page.goto('/families/le12');
  await expect(page.getByRole('heading', { name: 'Ngày họp họ' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ảnh họp họ' })).toBeVisible();
  // Lines the owner typed one under the other are read one under the other.
  expect(await page.getByText('8 giờ: dâng hương').innerText()).toBe(agenda);
  await page.getByRole('button', { name: /Ảnh họp họ/ }).click();
  await expect(page.getByText('Album chưa có ảnh có thể chia sẻ.')).toBeVisible();
  expect(await page.getByText('Ảnh do bác Hai chụp').innerText()).toBe(albumNote);
});

test('owner can choose a guest tree and guests can open the shared phả đồ', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const server = siteServer();
  let saved: Record<string, unknown> | null = null;
  await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'GET /clans/3/website/selection': answer(200, {
      configured: true,
      version: recordedSite.version,
      treeIds: [3],
      eventIds: [],
      albumIds: [],
      guestTreeIds: [],
      guestEventIds: [],
      guestAlbumIds: [],
    }),
    'PUT /clans/3/website/selection': (route, call) => {
      saved = call.body as Record<string, unknown>;
      return route.fulfill({
        json: envelope(200, { ...saved, configured: true, version: recordedSite.version + 1 }),
      });
    },
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  const group = page.getByRole('group', { name: 'Cây gia phả' });
  await group.getByRole('checkbox', { name: 'Cho khách xem trên trang công khai' }).check();
  await expect(page.getByRole('button', { name: 'Lưu nội dung hiển thị' })).toBeDisabled();
  await group.getByLabel(/Tôi đã có sự đồng ý/).check();
  await page.getByRole('button', { name: 'Lưu nội dung hiển thị' }).click();
  await expect.poll(() => saved).toMatchObject({ guestTreeIds: [3] });

  await page.route('**/api/v1/public/clan-websites/le12**', (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const base = '/api/v1/public/clan-websites/le12';
    if (pathname === base)
      return route.fulfill({
        json: envelope(200, {
          slug: 'le12',
          title: 'Dòng họ Lê',
          description: 'Lời giới thiệu',
          theme: 'DEFAULT',
        }),
      });
    if (pathname === `${base}/trees`)
      return route.fulfill({ json: envelope(200, [{ id: 3, name: 'Gia phả họ Lê' }]) });
    if (pathname === `${base}/trees/3/graph`)
      return route.fulfill({
        json: envelope(200, {
          treeId: 3,
          version: 1,
          focusMemberId: null,
          direction: 'FAMILY',
          depth: 0,
          nodes: [
            {
              id: 9,
              fullName: 'Lê Văn A',
              gender: 'MALE',
              lifeStatus: 'ALIVE',
              birthYear: 1950,
              earliestBirth: null,
              latestBirth: null,
              earliestDeath: null,
              latestDeath: null,
              archived: false,
              mergedIntoId: null,
            },
          ],
          edges: [],
          limitReached: false,
          hasMore: false,
          completeness: 'SCOPE_COMPLETE',
        }),
      });
    if (pathname === `${base}/trees/3/members/9`)
      return route.fulfill({
        json: envelope(200, {
          id: 9,
          fullName: 'Lê Văn A',
          gender: 'MALE',
          lifeStatus: 'ALIVE',
          birthDate: null,
          deathDate: null,
          dateOfBirth: '1950-01-01',
          dateOfDeath: null,
          biography: 'Chuyện đời của ông A',
          hometown: 'Hà Nội',
          avatarUrl: null,
          generationLevel: 1,
          otherNames: [],
          sharePath: `/shared/profiles/${'A'.repeat(43)}`,
        }),
      });
    return route.fulfill({ status: 404, json: envelope(404, null, 'UNEXPECTED_TEST_REQUEST') });
  });
  await page.goto('/families/le12?tab=tree');
  await expect(page.getByRole('heading', { name: 'Gia phả họ Lê' })).toBeVisible();
  // The embedded tree takes the page's DEFAULT palette instead of the standalone app-green.
  await expect(page.locator('.api-clan-tree-section .api-tree-person').first()).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
  await expect(page.locator('.api-clan-tree-stage')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
  await page.getByRole('button', { name: /Lê Văn A/ }).click();
  await expect(page.getByText('Chuyện đời của ông A')).toBeVisible();
  // The guest profile is a label | value table like the member profile, not loose lines.
  const facts = page.locator('.api-guest-tree-member dl > div');
  await expect(facts.filter({ hasText: 'Ngày sinh' }).locator('dd')).toHaveText('01/01/1950');
  await expect(facts.filter({ hasText: 'Giới tính' }).locator('dd')).toBeVisible();
  const shareButton = page.getByRole('button', { name: 'Chia sẻ hồ sơ Lê Văn A' });
  await expect(shareButton).toBeVisible();
  const heading = page.locator('.api-guest-tree-member-heading');
  await expect(heading).toContainText('Lê Văn A');
  await shareButton.click();
  // The code and link open over the page, not as one more section under the profile.
  const share = page.getByRole('dialog', { name: 'Chia sẻ hồ sơ' });
  await expect(share.getByRole('img', { name: 'Mã QR mở hồ sơ Lê Văn A' })).toBeVisible();
  const link = `http://127.0.0.1:5173/shared/profiles/${'A'.repeat(43)}?mau=default&ho=le12`;
  await expect(share.getByLabel('Đường dẫn hồ sơ')).toHaveValue(link);
  await expect(share.getByRole('link', { name: 'Tải mã QR về máy' })).toHaveAttribute(
    'download',
    'ho-so-chia-se-qr.png',
  );
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await share.getByRole('button', { name: 'Sao chép' }).click();
  await expect(share.getByRole('button', { name: 'Đã sao chép' })).toBeVisible();
  await expect(share.getByRole('status')).toHaveText('Đã sao chép liên kết.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await share.getByRole('button', { name: 'Đóng' }).click();
  await expect(share).toBeHidden();
  await expect(shareButton).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('guest-tree-1280.png') });
});

test('public guest website (/families/:slug) renders saved themes (CO_TRANG, GARDEN, RONG_PHUONG, DEFAULT) on landing and article views', async ({
  page,
}, testInfo) => {
  const artwork = new Map<string, number>();
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.startsWith('/assets/website-themes/co-trang/'))
      artwork.set(pathname, response.status());
  });
  let activeTheme = {
    theme: 'CO_TRANG',
    themeConfiguration: {
      layout: 'CO_TRANG',
      font: 'BE_VIETNAM_PRO',
      primaryColor: '#8C231F',
      backgroundColor: '#FFF5DD',
      textColor: '#172D24',
      accentColor: '#C5973D',
    },
  };
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/public/clan-websites/le12')
      return route.fulfill({
        json: envelope(200, {
          slug: 'le12',
          title: 'Dòng họ Lê — Uống nước nhớ nguồn',
          description:
            'Không gian lưu giữ gia phả, lịch giỗ và gắn kết con cháu dòng họ Lê qua nhiều thế hệ.',
          ...activeTheme,
        }),
      });
    if (url.pathname === '/api/v1/public/clan-websites/le12/posts')
      return route.fulfill({
        json: envelope(
          200,
          paged(
            [
              {
                slug: 'le-gio-to-2026',
                title: 'Thư mời dự lễ giỗ cụ tổ năm 2026',
                excerpt: 'Kính mời bà con con cháu về nhà thờ họ dâng hương tưởng niệm.',
                publishedAt: '2026-11-20T08:00:00Z',
              },
            ],
            10,
          ),
        ),
      });
    if (url.pathname === '/api/v1/public/clan-websites/le12/posts/le-gio-to-2026')
      return route.fulfill({
        json: envelope(200, {
          slug: 'le-gio-to-2026',
          title: 'Thư mời dự lễ giỗ cụ tổ năm 2026',
          excerpt: 'Kính mời bà con con cháu về nhà thờ họ dâng hương tưởng niệm.',
          content: 'Kính gửi toàn thể con cháu nội ngoại dòng họ Lê.',
          publishedAt: '2026-11-20T08:00:00Z',
        }),
      });
    return route.fulfill({ status: 404, json: envelope(404, null, 'UNEXPECTED_TEST_REQUEST') });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/families/le12');
  const themed = page.locator('.api-clan-site.is-look-co-trang');
  await expect(themed).toBeVisible();
  await expect(themed).toHaveAttribute('data-theme', 'CO_TRANG');
  // Still on its seeded colours, the theme keeps the look's own lacquer, as the theme picker
  // previews it; colours a platform administrator changed replace it
  // (backend-website-theme-contrast.spec.ts).
  await expect(themed).toHaveCSS('background-color', 'rgb(42, 10, 16)');
  await expect(themed).not.toHaveAttribute('style');
  await expect(themed.getByRole('heading', { level: 1 })).toHaveText(
    'Dòng họ Lê — Uống nước nhớ nguồn',
  );
  await expect
    .poll(() => Object.keys(Object.fromEntries(artwork)).length)
    .toBeGreaterThanOrEqual(8);
  await expectNoSideScroll(page);
  await expectPlainWords(page, 'guest public CO_TRANG');
  // Full-bleed immersive layout fills the viewport width with whisper-slim utility strips.
  const box = await themed.boundingBox();
  expect(box?.width).toBe(1280);
  const headerBox = await page.locator('.api-guest-header').boundingBox();
  expect(headerBox?.height ?? 999).toBeLessThanOrEqual(48);
  const footerBox = await page.locator('.api-guest-footer').boundingBox();
  expect(footerBox?.height ?? 999).toBeLessThanOrEqual(40);
  await page.screenshot({
    path: testInfo.outputPath('guest-public-co-trang-1280.png'),
    fullPage: true,
  });

  // Switching tabs between "Bài viết" and "Trang chủ" must never jump or clip the top banner.
  const menu = themed.getByRole('navigation', { name: 'Mục trang dòng họ' });
  await menu.getByRole('link', { name: 'Bài viết', exact: true }).click();
  await expect(menu.getByRole('link', { name: 'Bài viết', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(themed.getByRole('heading', { level: 1 })).toBeInViewport();
  expect(await themed.evaluate((el) => el.scrollTop)).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(themed.getByRole('heading', { name: 'Lời nói đầu' })).toHaveCount(0);
  await expect(themed.getByRole('heading', { name: 'Bài viết của dòng họ' })).toBeVisible();
  await menu.getByRole('link', { name: 'Trang chủ', exact: true }).click();
  await expect(menu.getByRole('link', { name: 'Trang chủ', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(themed.getByRole('heading', { name: 'Lời nói đầu' })).toBeVisible();
  expect(await themed.evaluate((el) => el.scrollTop)).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.goBack();
  await expect(themed.getByRole('heading', { name: 'Bài viết của dòng họ' })).toBeVisible();
  await page.goForward();
  await expect(themed.getByRole('heading', { name: 'Lời nói đầu' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(themed).toBeVisible();
  await expectNoSideScroll(page);
  await page.screenshot({
    path: testInfo.outputPath('guest-public-co-trang-390.png'),
    fullPage: true,
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await themed.getByRole('link', { name: /Thư mời dự lễ giỗ cụ tổ năm 2026/ }).click();
  await expect(page.locator('.api-clan-site.is-look-co-trang.is-article-screen')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Thư mời dự lễ giỗ cụ tổ năm 2026' }),
  ).toBeVisible();
  await expectNoSideScroll(page);
  await page.waitForTimeout(400);
  await page.screenshot({
    path: testInfo.outputPath('guest-public-co-trang-post-1280.png'),
    fullPage: true,
  });

  for (const [code, lookClass] of [
    ['GARDEN', 'is-look-garden'],
    ['RONG_PHUONG', 'is-look-rong-phuong'],
    ['DEFAULT', 'is-look-default'],
  ] as const) {
    activeTheme = {
      theme: code,
      themeConfiguration: {
        ...activeTheme.themeConfiguration,
        layout: code,
      },
    };
    await page.goto('/families/le12');
    const el = page.locator(`.api-clan-site.${lookClass}`);
    await expect(el).toBeVisible();
    await expect(el).toHaveAttribute('data-theme', code);
    await expectNoSideScroll(page);
  }
});

test('the save bar of the page editor counts the problems left and leads to the first (P1-11)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const server = siteServer();
  const traffic = await serve(page, rec, { 'GET /clans/3/website': server.read });
  await signIn(page, rec);
  await go(page, '/website/edit');
  const title = page.getByLabel(/^Tên trang/);
  await expect(title).toHaveValue(recordedSite.title);
  await title.fill('');
  await title.blur();
  const bar = page.locator('.public-editor-savebar');
  await expect(bar).toContainText('Còn 1 lỗi');
  await expect(bar).toBeInViewport();
  await page.mouse.wheel(0, 2000);
  await bar.getByRole('button', { name: 'Đến lỗi đầu tiên', exact: true }).click();
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
  await title.fill('Gia phả họ Nguyễn làng Đông');
  await expect(bar).not.toContainText('lỗi');
  expect(traffic.writes).toEqual([]);
  expect(traffic.misses).toEqual([]);
});

test('owner uploads cover and media blocks, reorders, publishes, and member reads media blocks', async ({
  page,
}) => {
  const pngBytes = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex',
  );
  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const expiresAt = () => new Date(Date.now() + 60_000).toISOString();
  const stored = new Map<string, { body: Buffer; contentType: string }>();

  await page.route('**/mock-storage/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'PUT') {
      stored.set(pathname, {
        body: req.postDataBuffer() ?? Buffer.alloc(0),
        contentType: req.headers()['content-type'] ?? 'application/octet-stream',
      });
      return route.fulfill({ status: 200, body: '' });
    }
    const saved = stored.get(pathname);
    return route.fulfill({
      status: 200,
      contentType: saved?.contentType ?? 'application/octet-stream',
      body: saved?.body ?? pngBytes,
    });
  });

  let nextUploadId = 100;
  let nextAssetId = 200;
  const uploads = new Map<
    number,
    { fileName: string; contentType: string; fileSize: number; mediaType: string }
  >();
  const assets = new Map<
    number,
    { assetId: number; fileName: string; mimeType: string; fileSize: number; mediaType: string }
  >();
  type MockPost = {
    id: number;
    websiteId: number;
    authorId: number;
    slug: string;
    title: string;
    content: string;
    excerpt: string | null;
    status: string;
    version: number;
    publishedAt: string | null;
    coverAssetId: number | null;
    blocks: Array<{ type: string; [key: string]: unknown }>;
  };
  const postState: { post: MockPost | null } = { post: null };
  let memberCanReadMedia = true;

  const ticketFor = (requestUrl: string, assetId: number) => ({
    url: new URL(`/mock-storage/asset-${assetId}`, requestUrl).href,
    httpMethod: 'GET',
    expiresAt: expiresAt(),
    requiredHeaders: {},
  });

  const server = siteServer();
  server.state.site = { ...recordedSite, isPublished: true, visibility: 'PUBLIC' };
  const traffic = await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'POST /clans/3/website/media/uploads': (route, call) => {
      const body = call.body as { fileName: string; contentType: string; fileSize: number };
      const uploadId = ++nextUploadId;
      const mediaType = body.contentType.startsWith('image/')
        ? 'IMAGE'
        : body.contentType.startsWith('video/')
          ? 'VIDEO'
          : 'DOCUMENT';
      uploads.set(uploadId, { ...body, mediaType });
      return route.fulfill({
        status: 201,
        json: envelope(201, {
          uploadId,
          ...body,
          mediaType,
          upload: {
            url: new URL(`/mock-storage/upload-${uploadId}`, route.request().url()).href,
            httpMethod: 'PUT',
            expiresAt: expiresAt(),
            requiredHeaders: { 'content-type': body.contentType },
          },
        }),
      });
    },
    'POST /clans/3/website/media/uploads/101/finalize': (route) => {
      const meta = uploads.get(101)!;
      const asset = {
        assetId: ++nextAssetId,
        mediaType: meta.mediaType,
        mimeType: meta.contentType,
        fileSize: meta.fileSize,
        fileName: meta.fileName,
      };
      assets.set(asset.assetId, asset);
      stored.set(`/mock-storage/asset-${asset.assetId}`, stored.get('/mock-storage/upload-101')!);
      return route.fulfill({ json: envelope(200, asset) });
    },
    'POST /clans/3/website/media/uploads/102/finalize': (route) => {
      const meta = uploads.get(102)!;
      const asset = {
        assetId: ++nextAssetId,
        mediaType: meta.mediaType,
        mimeType: meta.contentType,
        fileSize: meta.fileSize,
        fileName: meta.fileName,
      };
      assets.set(asset.assetId, asset);
      stored.set(`/mock-storage/asset-${asset.assetId}`, stored.get('/mock-storage/upload-102')!);
      return route.fulfill({ json: envelope(200, asset) });
    },
    'POST /clans/3/website/media/uploads/103/finalize': (route) => {
      const meta = uploads.get(103)!;
      const asset = {
        assetId: ++nextAssetId,
        mediaType: meta.mediaType,
        mimeType: meta.contentType,
        fileSize: meta.fileSize,
        fileName: meta.fileName,
      };
      assets.set(asset.assetId, asset);
      stored.set(`/mock-storage/asset-${asset.assetId}`, stored.get('/mock-storage/upload-103')!);
      return route.fulfill({ json: envelope(200, asset) });
    },
    'GET /clans/3/website/media/201/download': (route) =>
      route.fulfill({ json: envelope(200, ticketFor(route.request().url(), 201)) }),
    'GET /clans/3/website/media/202/download': (route) =>
      route.fulfill({ json: envelope(200, ticketFor(route.request().url(), 202)) }),
    'GET /clans/3/website/media/203/download': (route) =>
      route.fulfill({ json: envelope(200, ticketFor(route.request().url(), 203)) }),
    'POST /clans/3/website/posts': (route, call) => {
      const body = call.body as {
        slug: string;
        title: string;
        excerpt: string | null;
        coverAssetId?: number | null;
        blocks: Array<{ type: string; text?: string; assetId?: number; caption?: string }>;
      };
      const enrichedBlocks = body.blocks.map((block) => {
        if (block.type === 'TEXT') return block;
        const meta = assets.get(block.assetId!)!;
        return {
          ...block,
          mimeType: meta.mimeType,
          fileSize: meta.fileSize,
          fileName: meta.fileName,
        };
      });
      postState.post = {
        id: 901,
        websiteId: recordedSite.id,
        authorId: 1,
        slug: body.slug,
        title: body.title,
        content: 'Bài viết có ảnh bìa và khối đa phương tiện.',
        excerpt: body.excerpt,
        status: 'DRAFT',
        version: 0,
        publishedAt: null,
        coverAssetId: body.coverAssetId ?? null,
        blocks: enrichedBlocks,
      };
      return route.fulfill({ status: 201, json: envelope(201, postState.post) });
    },
    'POST /clans/3/website/posts/901/publish': (route) => {
      postState.post = {
        ...postState.post!,
        status: 'PUBLISHED',
        version: 1,
        publishedAt: '2026-12-01T10:00:00Z',
      };
      return route.fulfill({ json: envelope(200, postState.post) });
    },
    'GET /clans/3/website/posts': (route) =>
      route.fulfill({ json: envelope(200, paged(postState.post ? [postState.post] : [], 10)) }),
    'GET /clans/3/website/content': answer(200, readerSite),
    'GET /clans/3/website/content/posts': (route) =>
      route.fulfill({
        json: envelope(
          200,
          paged(
            postState.post
              ? [
                  {
                    slug: postState.post.slug,
                    title: postState.post.title,
                    excerpt: postState.post.excerpt,
                    publishedAt: postState.post.publishedAt,
                  },
                ]
              : [],
            10,
          ),
        ),
      }),
    'GET /clans/3/website/content/posts/le-gio-to-ho-le': (route) =>
      route.fulfill({ json: envelope(200, postState.post) }),
    'GET /clans/3/website/content/posts/le-gio-to-ho-le/media/201/download': (route) =>
      memberCanReadMedia
        ? route.fulfill({ json: envelope(200, ticketFor(route.request().url(), 201)) })
        : route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') }),
    'GET /clans/3/website/content/posts/le-gio-to-ho-le/media/202/download': (route) =>
      memberCanReadMedia
        ? route.fulfill({ json: envelope(200, ticketFor(route.request().url(), 202)) })
        : route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') }),
    'GET /clans/3/website/content/posts/le-gio-to-ho-le/media/203/download': (route) =>
      memberCanReadMedia
        ? route.fulfill({ json: envelope(200, ticketFor(route.request().url(), 203)) })
        : route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') }),
  });

  await signIn(page, rec);
  await go(page, '/website/edit');
  await page.getByRole('button', { name: 'Viết bài mới' }).click();

  const dialog = page.getByRole('dialog', { name: 'Viết bài mới' });
  await dialog.getByLabel(/^Tiêu đề/).fill('Lễ giỗ tổ họ Lê');
  await dialog.getByLabel(/^Tóm tắt/).fill('Kèm ảnh bìa, ảnh và tài liệu PDF');

  // Invalid file type rejected client-side before upload ticket request.
  const fileInputs = dialog.locator('input[type="file"]');
  await fileInputs.nth(1).setInputFiles({
    name: 'bad.html',
    mimeType: 'text/html',
    buffer: Buffer.from('<html>no</html>'),
  });
  await expect(dialog.getByRole('alert')).toContainText('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP');

  // Upload cover image (101 -> 201), content image (102 -> 202), PDF (103 -> 203).
  await fileInputs.nth(0).setInputFiles({
    name: 'bia.png',
    mimeType: 'image/png',
    buffer: pngBytes,
  });
  await expect(dialog.getByText('Đã chọn ảnh bìa')).toBeVisible();

  await dialog.locator('.api-composer-block textarea').fill('Mở đầu lễ giỗ tổ.');

  await fileInputs.nth(1).setInputFiles({
    name: 'nha-tho.png',
    mimeType: 'image/png',
    buffer: pngBytes,
  });
  await expect(dialog.getByText('#2 · Ảnh')).toBeVisible();

  await fileInputs.nth(3).setInputFiles({
    name: 'van-khan.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBytes,
  });
  await expect(dialog.getByText('#3 · Tài liệu PDF')).toBeVisible();

  // Add caption to photo block and move photo block above text block.
  await dialog.getByPlaceholder('Ví dụ: Lễ dâng hương ngày giỗ tổ').first().fill('Ảnh nhà thờ họ');
  await dialog.getByRole('button', { name: 'Chuyển khối 2 lên' }).click();
  await expect(dialog.getByText('#1 · Ảnh')).toBeVisible();
  await expect(dialog.getByText('#2 · Đoạn văn')).toBeVisible();

  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Lưu và đăng' }).click();
  await expect(dialog).toBeHidden();

  expect(postState.post).toBeTruthy();
  expect(postState.post?.coverAssetId).toBe(201);
  expect(postState.post?.blocks.map((b) => b.type)).toEqual(['IMAGE', 'TEXT', 'FILE']);

  // Member portal renders cover, ordered image, text, and PDF card.
  await go(page, '/website?post=le-gio-to-ho-le');
  await expect(page.getByRole('heading', { level: 1, name: 'Lễ giỗ tổ họ Lê' })).toBeVisible();
  await expect(page.locator('.api-post-cover img')).toBeVisible();
  await expect(page.getByText('Ảnh nhà thờ họ')).toBeVisible();
  await expect(page.getByText('Mở đầu lễ giỗ tổ.')).toBeVisible();
  await expect(page.getByText('van-khan.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Tải xuống' }).click();

  // Revoking post media access shows friendly error instead of broken/cached download.
  memberCanReadMedia = false;
  await page.getByRole('button', { name: 'Tải xuống' }).click();
  await expect(page.locator('.api-post-file-card').getByRole('alert')).toBeVisible();
  expect(traffic.misses).toEqual([]);
});

test('section 3 selection save error shows save failure title instead of load failure title', async ({
  page,
}) => {
  const server = siteServer();
  const traffic = await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'GET /clans/3/website/selection': answer(200, {
      configured: false,
      version: recordedSite.version,
      treeIds: [],
      eventIds: [],
      albumIds: [],
    }),
    'PUT /clans/3/website/selection': (route) =>
      route.fulfill({
        status: 400,
        json: envelope(400, null, 'WEBSITE_INVALID_REQUEST'),
      }),
  });
  await signIn(page, rec);
  await go(page, '/website/edit');
  const section = page.locator('section', { hasText: 'Nội dung hiển thị' });
  await section.locator('input[type="checkbox"]').first().check();
  await section.getByRole('button', { name: 'Lưu nội dung hiển thị' }).click();
  const alert = section.getByRole('alert');
  await expect(alert).toContainText('Chưa lưu được nội dung hiển thị');
  expect(traffic.misses).toEqual([]);
});

test('the live preview of a public page closes with the line the clan page closes with', async ({
  page,
}) => {
  await serve(page, rec, {
    ...publishedPage([]),
    'GET /clans/3/website': answer(200, {
      ...recordedSite,
      visibility: 'PUBLIC',
      isPublished: true,
    }),
  });
  await signIn(page, rec);
  await go(page, '/website');
  const line = await page.locator('.api-clan-site-foot small').innerText();
  await go(page, '/website/edit');
  const footer = page.getByLabel('Bản xem trước trang dòng họ').locator('footer');
  await expect(footer).toContainText(line);
  await expect(footer).not.toContainText('Chỉ thành viên');
});

test('section 3 keeps its groups apart, and its order buttons decide what readers see first', async ({
  page,
}, testInfo) => {
  const first = 'Giỗ tổ năm 2025';
  const second = 'Cấp Giấy chứng nhận đủ điều kiện buôn bán thuốc bảo vệ thực vật';
  const server = siteServer();
  let selection = {
    configured: true,
    version: recordedSite.version,
    treeIds: [3],
    eventIds: [],
    albumIds: [77, 78],
    guestTreeIds: [],
    guestEventIds: [],
    guestAlbumIds: [77, 78],
  };
  const saved: unknown[] = [];
  let releaseSelection = () => {};
  const selectionRefetched = new Promise<void>((resolve) => {
    releaseSelection = resolve;
  });
  await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'GET /clans/3/website/selection': async (route) => {
      if (saved.length) await selectionRefetched;
      return route.fulfill({ json: envelope(200, selection) });
    },
    'PUT /clans/3/website/selection': (route, call) => {
      saved.push(call.body);
      if ((call.body as { version: number }).version !== selection.version)
        return route.fulfill({ status: 409, json: envelope(409, null, 'VERSION_CONFLICT') });
      selection = {
        ...selection,
        ...(call.body as typeof selection),
        version: selection.version + 1,
      };
      return route.fulfill({ json: envelope(200, selection) });
    },
    'GET /clans/3/media-albums': answer(
      200,
      paged(
        [
          { id: 77, clanId: 3, name: first },
          { id: 78, clanId: 3, name: second },
        ],
        100,
      ),
    ),
  });
  await signIn(page, rec);
  await page.setViewportSize({ width: 1280, height: 720 });
  await go(page, '/website/edit');
  const section = page.locator('.public-editor-section', { hasText: 'Nội dung hiển thị' });
  const albums = section.getByRole('group', { name: 'Album ảnh' });
  const order = albums.getByRole('listitem');
  await expect(order).toHaveText([first, second]);
  await section.screenshot({ path: testInfo.outputPath('section-3-1280.png') });

  // No group touches the next one, and the save button does not sit on the last group's edge.
  const gaps = await section.evaluate((node) => {
    const groups = [...node.querySelectorAll('fieldset')].map((box) => box.getBoundingClientRect());
    const save = [...node.querySelectorAll('button')].at(-1)!.getBoundingClientRect();
    return [...groups.slice(1), save].map((box, index) => box.top - groups[index]!.bottom);
  });
  expect(gaps).toHaveLength(3);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(16);

  const raise = albums.getByRole('button', { name: `Đưa ${second} lên` });
  const size = (await raise.boundingBox())!;
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(32);
  await raise.click();
  await expect(order).toHaveText([second, first]);
  await expect(raise).toBeDisabled();
  const save = section.getByRole('button', { name: 'Lưu nội dung hiển thị' });
  const confirmation = section.getByText('Đã lưu nội dung hiển thị.');
  try {
    await save.click();
    await expect(confirmation).toBeVisible();
    // Guests get the same order as members.
    expect(saved).toMatchObject([{ albumIds: [78, 77], guestAlbumIds: [78, 77] }]);
    await expect(order).toHaveText([second, first]);
    // The successful save is authoritative even while the follow-up GET is still pending.
    await expect(raise).toBeDisabled();
    await albums.getByRole('button', { name: `Đưa ${second} xuống` }).click();
    await save.click();
    await expect(confirmation).toBeVisible();
    expect(saved[1]).toMatchObject({ version: recordedSite.version + 1, albumIds: [77, 78] });
  } finally {
    releaseSelection();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSideScroll(page);
  await section.screenshot({ path: testInfo.outputPath('section-3-390.png') });
});

test('members pick among the chosen trees in the order the owner gave them', async ({ page }) => {
  const member = recording('member');
  const trees = (
    member.reads['/family-trees?clanId=3&page=0&size=50']!.body as {
      data: { content: { id: number; name: string }[] };
    }
  ).data.content;
  const branch = { ...trees[0]!, id: 33, name: 'Gia phả chi thứ' };
  await serve(page, member, {
    ...publishedPage(readerPosts),
    'GET /family-trees': (route, call) =>
      route.fulfill(
        call.query.get('clanId') === '3'
          ? { json: envelope(200, paged([...trees, branch], 50)) }
          : { json: member.reads[`/family-trees?${call.query}`]!.body },
      ),
    'GET /clans/3/website/content/selection': answer(200, {
      configured: true,
      version: 1,
      treeIds: [branch.id, trees[0]!.id],
      eventIds: [],
      albumIds: [],
    }),
  });
  await signIn(page, member);
  await go(page, '/website?tab=tree');
  await expect(page.getByRole('combobox', { name: 'Chọn phả đồ' }).getByRole('option')).toHaveText([
    branch.name,
    trees[0]!.name,
  ]);
});

test('long album names and guest visibility stay on separate rows on mobile', async ({ page }) => {
  const name = 'Cấp Giấy chứng nhận đủ điều kiện buôn bán thuốc bảo vệ thực vật';
  const server = siteServer();
  await serve(page, rec, {
    'GET /clans/3/website': server.read,
    'GET /clans/3/website/selection': answer(200, {
      configured: true,
      version: recordedSite.version,
      treeIds: [],
      eventIds: [],
      albumIds: [77],
      guestEventIds: [],
      guestAlbumIds: [77],
    }),
    'GET /clans/3/media-albums': answer(200, paged([{ id: 77, clanId: 3, name }], 100)),
  });
  await signIn(page, rec);
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '/website/edit');
  const album = page.getByRole('group', { name: 'Album ảnh' }).locator('.api-selection-item');
  await expect(album.getByText(name)).toBeVisible();
  await expect(album.getByText('Cho khách xem trên trang công khai')).toBeVisible();
  const bounds = await album.evaluate((node) => {
    const title = node.querySelector('.api-selection-item-name')!.getBoundingClientRect();
    const guest = node.querySelector('.api-selection-item-guest')!.getBoundingClientRect();
    return {
      titleBottom: title.bottom,
      guestTop: guest.top,
      right: Math.max(title.right, guest.right),
    };
  });
  expect(bounds.guestTop).toBeGreaterThanOrEqual(bounds.titleBottom);
  expect(bounds.right).toBeLessThanOrEqual(390);
  await expectNoSideScroll(page);
});

test('a guest album draws large pictures and opens them in a viewer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await page.route('https://album.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: pixel }),
  );
  await page.route('**/api/v1/public/clan-websites/le12**', (route) => {
    const { pathname } = new URL(route.request().url());
    const base = '/api/v1/public/clan-websites/le12';
    if (pathname === base)
      return route.fulfill({
        json: envelope(200, {
          slug: 'le12',
          title: 'Dòng họ Lê',
          description: 'Lời giới thiệu',
          theme: 'DEFAULT',
        }),
      });
    if (pathname === `${base}/posts`) return route.fulfill({ json: envelope(200, paged([], 10)) });
    if (pathname === `${base}/albums`)
      return route.fulfill({
        json: envelope(200, [{ id: 7, name: 'Ảnh họp họ', description: 'Kỷ niệm năm 2026' }]),
      });
    if (pathname === `${base}/albums/7`)
      return route.fulfill({
        json: envelope(200, {
          id: 7,
          name: 'Ảnh họp họ',
          description: 'Kỷ niệm năm 2026',
          images: {
            content: [
              { id: 9, caption: 'Nhà thờ họ', url: 'https://album.test/le12/hoi-le.jpg' },
              { id: 10, caption: 'Cổng làng', url: 'https://album.test/le12/cong-lang.jpg' },
            ],
            last: true,
          },
        }),
      });
    return route.fulfill({ status: 404, json: envelope(404, null, 'UNEXPECTED_TEST_REQUEST') });
  });
  await page.goto('/families/le12?tab=albums');
  await page.getByRole('button', { name: /Ảnh họp họ/ }).click();
  const photo = page.getByRole('button', { name: 'Xem ảnh 1: Nhà thờ họ' });
  await expect(photo).toBeVisible();
  expect((await photo.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(240);
  await photo.click();
  const viewer = page.getByRole('dialog');
  await expect(viewer.getByRole('heading', { name: 'Nhà thờ họ' })).toBeVisible();
  await expect(viewer.getByRole('img', { name: 'Nhà thờ họ' })).toHaveAttribute(
    'src',
    'https://album.test/le12/hoi-le.jpg',
  );
  await expect(viewer.getByText('1 / 2')).toBeVisible();
  await viewer.getByRole('button', { name: 'Ảnh sau' }).click();
  await expect(viewer.getByRole('heading', { name: 'Cổng làng' })).toBeVisible();
  await expect(viewer.getByRole('img', { name: 'Cổng làng' })).toHaveAttribute(
    'src',
    'https://album.test/le12/cong-lang.jpg',
  );
  await viewer.getByRole('button', { name: 'Đóng' }).click();
  await expect(viewer).toHaveCount(0);
});
