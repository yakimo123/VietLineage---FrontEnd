import { expect, test } from '@playwright/test';
import {
  envelope,
  expectNoSideScroll,
  expectPlainWords,
  go,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

/**
 * The clan page editor (Quản trị → Trang dòng họ), the personal account page and the guest
 * page, on the Stitch screens. Reads of the fictional demo clan are replayed
 * (tests/fixtures/api-stitch/owner.json); every write is answered by the test itself.
 * Intercepted contracts only: not live backend evidence.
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
  await go(page, '/administration/public-page');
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
  await leave.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
  await expect(page).toHaveURL(/\/administration\/public-page$/);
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
  await go(page, '/administration/public-page');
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
  await page.getByRole('textbox', { name: /Số điện thoại/ }).fill('0912345678');
  await page.getByRole('button', { name: 'Gửi mã xác minh' }).click();
  await expect(page.getByText('Xác minh qua tin nhắn đang hoàn thiện')).toBeVisible();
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
