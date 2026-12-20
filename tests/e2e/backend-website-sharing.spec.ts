import { expect, test, type Page, type Route } from '@playwright/test';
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
  type Call,
  type Handler,
  type Traffic,
} from '../support/stitch-replay';

/**
 * Sharing the clan page outside the clan (BE a0d90c4, switched on by the deployment): the owner
 * chooses the readers, gives out access codes and revokes them. Reads of the fictional demo clan
 * are replayed; the page, its posts and its codes are answered here the way the server keeps them
 * (a published page is edited by taking it down first; changing readers hides published posts and
 * ends earlier codes). Intercepted contracts only: not live backend evidence.
 */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Intercepted contract tests require API mode; not live BE evidence.',
);
test.use({ viewport: { width: 1440, height: 960 } });

type Site = {
  id: number;
  clanId: number;
  slug: string;
  title: string;
  description: string;
  theme: string;
  visibility: 'PRIVATE' | 'PUBLIC' | 'PROTECTED';
  isPublished: boolean;
  version: number;
};
type Post = {
  id: number;
  slug: string;
  title: string;
  status: string;
  version: number;
  publishedAt: string | null;
};
type Code = {
  id: number;
  version: number;
  trustedIssuance: boolean;
  isActive: boolean;
  maxUses: number;
  usedCount: number;
  issuedAt: string;
  expiresAt: string;
};
const rec = recording('owner');
const recordedSite = (rec.reads['/clans/3/website']!.body as { data: Site }).data;
const recordedPosts = (
  rec.reads['/clans/3/website/posts?page=0&size=10']!.body as { data: { content: Post[] } }
).data.content;
const NOW = rec.meta.recordedAt;
const SECRETS = [
  'Hq7v-R2mXw9TzL4pN8sJd6fHb3yGc5aEu1oWi_PlQrS',
  'Wm4k_Zt8Ra2Qe9Yu-Ip3Os6Pd1Fg7Hj5Kl0Xc2Vb8Nn',
];
const letter = 'Thư ngỏ của Ban liên lạc họ Lê Đình';

/** The clan page as the server keeps it, with every write recorded for the assertions. */
function pageServer(
  start: Partial<Site>,
  { sharing = true, publicOpen = true, codes = [] as Code[] } = {},
) {
  const state = {
    site: { ...recordedSite, ...start } as Site,
    posts: recordedPosts.map((post) => ({ ...post })),
    codes: codes.map((code) => ({ ...code })),
    writes: [] as { call: string; body: unknown }[],
  };
  const ok = (route: Route, data: unknown) => route.fulfill({ json: envelope(200, data) });
  const refuse = (route: Route, status: number, code: string) =>
    route.fulfill({ status, json: envelope(status, null, code) });
  const log = (call: Call) =>
    state.writes.push({ call: `${call.method} ${call.path}`, body: call.body });
  const bump = (patch: Partial<Site>) =>
    (state.site = { ...state.site, ...patch, version: state.site.version + 1 });
  const revoke: Record<string, Handler> = {};
  for (const id of [4, 5, 6, 7])
    revoke[`POST /clans/3/website/access-codes/${id}/revoke`] = (route, call) => {
      log(call);
      const code = state.codes.find((item) => item.id === id)!;
      // Like the server: the version must be current and the code still active.
      if ((call.body as { version: number }).version !== code.version)
        return refuse(route, 409, 'WEBSITE_VERSION_CONFLICT');
      if (!code.isActive) return refuse(route, 409, 'WEBSITE_STATE_CONFLICT');
      Object.assign(code, { isActive: false, version: code.version + 1 });
      return ok(route, code);
    };
  // Like the server: a post goes back on show at its current version, once the owner
  // acknowledged who will read it.
  const sharePost: Record<string, Handler> = {};
  for (const id of [1, 2, 3])
    sharePost[`POST /clans/3/website/posts/${id}/publish`] = (route, call) => {
      log(call);
      const post = state.posts.find((item) => item.id === id);
      const body = call.body as { version: number; acknowledgeAudienceDisclosure?: boolean };
      if (!post) return refuse(route, 404, 'RESOURCE_NOT_FOUND');
      if (body.acknowledgeAudienceDisclosure !== true)
        return refuse(route, 400, 'VALIDATION_ERROR');
      if (body.version !== post.version) return refuse(route, 409, 'WEBSITE_VERSION_CONFLICT');
      Object.assign(post, { status: 'PUBLISHED', version: post.version + 1, publishedAt: NOW });
      return ok(route, {
        ...post,
        websiteId: state.site.id,
        authorId: 1,
        content: post.title,
        excerpt: null,
      });
    };
  const handlers: Record<string, Handler> = {
    [`GET /public/clan-websites/${recordedSite.slug}`]: sharing
      ? answer(404, null, 'RESOURCE_NOT_FOUND')
      : answer(503, null, 'WEBSITE_SHARING_UNAVAILABLE'),
    'GET /clans/3/website': (route) => ok(route, state.site),
    'GET /clans/3/website/posts': (route, call) => {
      const status = call.query.get('status');
      return ok(
        route,
        paged(
          state.posts.filter((post) => !status || post.status === status),
          10,
        ),
      );
    },
    'POST /clans/3/website/unpublish': (route, call) => {
      log(call);
      return ok(route, bump({ isPublished: false }));
    },
    'POST /clans/3/website/publish': (route, call) => {
      log(call);
      return ok(route, bump({ isPublished: true }));
    },
    'PATCH /clans/3/website': (route, call) => {
      log(call);
      const { visibility } = call.body as { visibility: Site['visibility'] };
      if (state.site.isPublished) return refuse(route, 409, 'WEBSITE_STATE_CONFLICT');
      if (visibility !== 'PRIVATE' && !sharing)
        return refuse(route, 503, 'WEBSITE_SHARING_UNAVAILABLE');
      if (visibility === 'PUBLIC' && !publicOpen)
        return refuse(route, 503, 'WEBSITE_SHARING_UNAVAILABLE');
      if (visibility !== state.site.visibility)
        state.posts = state.posts.map((post) =>
          post.status === 'PUBLISHED'
            ? { ...post, status: 'HIDDEN', version: post.version + 1 }
            : post,
        );
      return ok(route, bump({ visibility }));
    },
    'GET /clans/3/website/access-codes': (route) =>
      ok(
        route,
        paged(
          [...state.codes].sort((a, b) => b.id - a.id),
          10,
        ),
      ),
    'POST /clans/3/website/access-codes': (route, call) => {
      log(call);
      const { maxUses, expiresAt } = call.body as { maxUses: number; expiresAt?: string };
      const id = 5 + state.codes.filter((code) => code.id >= 5).length;
      const code: Code = {
        id,
        version: 0,
        trustedIssuance: true,
        isActive: true,
        maxUses,
        usedCount: 0,
        issuedAt: NOW,
        expiresAt: expiresAt ?? new Date(Date.parse(NOW) + 7 * 86_400_000).toISOString(),
      };
      state.codes.push(code);
      return ok(route, { metadata: code, code: SECRETS[id - 5] });
    },
    ...revoke,
    ...sharePost,
  };
  return { state, handlers };
}

async function openEditor(page: Page, server: ReturnType<typeof pageServer>): Promise<Traffic> {
  const traffic = await serve(page, rec, server.handlers);
  await signIn(page, rec);
  await go(page, '/administration/public-page');
  return traffic;
}
const writes = (server: ReturnType<typeof pageServer>) =>
  server.state.writes.map((write) => write.call);

test('the owner shares a published page by code after a clear warning; posts wait to be shared again', async ({
  page,
}) => {
  const server = pageServer({ isPublished: true });
  const v = server.state.site.version;
  const traffic = await openEditor(page, server);
  await expect(page.getByText('Chưa bật')).toHaveCount(0);
  const byCode = page.getByRole('radio', { name: /Bằng mã truy cập/ });
  await expect(byCode).toBeEnabled();
  await byCode.click();
  const dialog = page.getByRole('dialog', { name: 'Đổi người xem trang?' });
  await expect(dialog).toContainText('Nội bộ dòng họ → Bằng mã truy cập');
  await expect(dialog).toContainText('1 bài đã đăng sẽ chuyển sang ẩn');
  await expect(dialog).toContainText('Trang được gỡ trong giây lát rồi xuất bản lại');
  // Here the owner keeps the posts to share again later, one by one.
  await dialog.getByRole('checkbox', { name: /Đăng lại 1 bài ngay sau khi đổi/ }).uncheck();
  await expect(dialog).toContainText('Hãy đăng lại những bài muốn chia sẻ.');
  // Nothing is sent before the owner confirms who will read the page.
  const confirm = dialog.getByRole('button', { name: 'Đổi người xem' });
  await expect(confirm).toBeDisabled();
  await expect(byCode).not.toBeChecked();
  await dialog.getByRole('checkbox', { name: /cả người ngoài có mã truy cập/ }).check();
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã đổi người xem: thành viên và người có mã' }),
  ).toContainText('Các bài đã đăng đã chuyển sang ẩn');
  expect(server.state.writes).toEqual([
    { call: 'POST /clans/3/website/unpublish', body: { version: v } },
    {
      call: 'PATCH /clans/3/website',
      body: {
        version: v + 1,
        title: recordedSite.title,
        description: recordedSite.description,
        visibility: 'PROTECTED',
      },
    },
    {
      call: 'POST /clans/3/website/publish',
      body: { version: v + 2, acknowledgeAudienceDisclosure: true },
    },
  ]);
  await expect(byCode).toBeChecked();
  await expect(page.locator('.api-website-status dd').last()).toHaveText('Người có mã truy cập');
  await expect(page.locator('.api-website-status h2 .badge')).toHaveText(
    'Đang hiển thị · khách cần mã',
  );
  // The letter that was published now waits to be published again, for the new readers.
  const row = page.locator('.api-post-list > li').filter({ hasText: letter });
  await expect(row).toContainText('Người xem trang không thấy bài này cho tới khi đăng lại.');
  await row.getByRole('button', { name: 'Đăng lại' }).click();
  const postDialog = page.getByRole('dialog', { name: 'Đăng bài lên trang dòng họ' });
  await expect(postDialog).toContainText('thành viên dòng họ và người ngoài có mã truy cập');
  await expect(
    postDialog.getByRole('checkbox', { name: /người có mã truy cập cùng xem/ }),
  ).not.toBeChecked();
  await postDialog.getByRole('button', { name: 'Để sau' }).click();
  // The guest address and the codes are now offered.
  await expect(page.getByText('Địa chỉ cho khách có mã')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mã truy cập cho khách' })).toBeVisible();
  await expect(page.getByText('Chưa có mã nào được cấp.')).toBeVisible();
  expect(writes(server)).toHaveLength(3);
  await expectPlainWords(page, 'page shared by code');
  await expectNoSideScroll(page);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('changing who reads the page shares the posts that were on show again, while the owner keeps that ticked', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const server = pageServer({ isPublished: true });
  // A post the owner hid earlier must stay hidden.
  server.state.posts.push({
    id: 3,
    slug: 'bai-da-an-tu-truoc',
    title: 'Bài đã ẩn từ trước',
    status: 'HIDDEN',
    version: 4,
    publishedAt: '2026-10-01T02:00:00Z',
  });
  const v = server.state.site.version;
  const traffic = await openEditor(page, server);
  await page.getByRole('radio', { name: /Bằng mã truy cập/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Đổi người xem trang?' });
  await expect(
    dialog.getByRole('checkbox', { name: 'Đăng lại 1 bài ngay sau khi đổi, cho người xem mới.' }),
  ).toBeChecked();
  await expect(dialog).toContainText(
    '1 bài đã đăng sẽ chuyển sang ẩn, rồi được đăng lại cho người xem mới.',
  );
  await dialog.getByRole('checkbox', { name: /cả người ngoài có mã truy cập/ }).check();
  // A two-line label leaves its box whole, and at 1280×720 the whole choice, its button
  // included, fits on screen.
  for (const box of await dialog.getByRole('checkbox').all())
    expect((await box.boundingBox())!.width).toBeGreaterThanOrEqual(12);
  const confirm = dialog.getByRole('button', { name: 'Đổi người xem' });
  await expect(confirm).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('change-readers-1280.png') });
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã đổi người xem: thành viên và người có mã' }),
  ).toContainText('Đã đăng lại 1 bài cho người xem mới.');
  expect(writes(server)).toEqual([
    'POST /clans/3/website/unpublish',
    'PATCH /clans/3/website',
    'POST /clans/3/website/publish',
    'POST /clans/3/website/posts/1/publish',
  ]);
  expect(server.state.site.version).toBe(v + 3);
  // The change hid the letter at version 2; it goes back on show at that version, acknowledged.
  expect(server.state.writes.at(-1)!.body).toEqual({
    version: 2,
    acknowledgeAudienceDisclosure: true,
  });
  const row = page.locator('.api-post-list > li').filter({ hasText: letter });
  await expect(row).toContainText('Đã đăng');
  await expect(row.getByRole('button', { name: 'Ẩn bài' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Đăng lại' })).toHaveCount(0);
  expect(server.state.posts.find((post) => post.id === 3)).toMatchObject({
    status: 'HIDDEN',
    version: 4,
  });
  await expectPlainWords(page, 'posts shared again');
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('a new code is shown once with an invitation to copy, counted, and revoked after confirming', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const server = pageServer({ isPublished: true, visibility: 'PROTECTED' });
  const traffic = await openEditor(page, server);
  const codes = page.locator('.api-codes');
  const uses = codes.getByLabel('Số lượt dùng');
  const create = codes.getByRole('button', { name: 'Tạo mã' });
  // Uses outside what the server allows are explained here.
  await uses.fill('1001');
  await create.click();
  await expect(codes.getByText('Số lượt dùng từ 1 đến 1.000.')).toBeVisible();
  expect(writes(server)).toEqual([]);
  await uses.fill('20');
  await create.click();
  const fresh = codes.locator('.api-code-fresh');
  await expect(fresh.locator('code')).toHaveText(SECRETS[0]!);
  await expect(fresh).toContainText('chỉ hiện một lần');
  // Seven days is the server's own default, so nothing else is sent.
  expect(server.state.writes).toEqual([
    { call: 'POST /clans/3/website/access-codes', body: { maxUses: 20 } },
  ]);
  await fresh.getByRole('button', { name: 'Sao chép lời mời' }).click();
  await expect(fresh.getByRole('button', { name: 'Đã sao chép' })).toBeVisible();
  const invitation = await page.evaluate(() => navigator.clipboard.readText());
  expect(invitation).toContain(`/families/${recordedSite.slug}`);
  expect(invitation).toContain(`Mã truy cập: ${SECRETS[0]}`);
  expect(invitation).toContain('20 lần');
  const first = codes.locator('.api-code-list > li').filter({ hasText: 'Mã #5' });
  await expect(first).toContainText('Đang dùng');
  await expect(first).toContainText('Đã dùng 0/20 lượt');
  // Thirty days stays inside the server's limit, counted from now.
  await codes.getByLabel('Hiệu lực').selectOption({ label: '30 ngày' });
  await uses.fill('1');
  await create.click();
  await expect(fresh.locator('code')).toHaveText(SECRETS[1]!);
  const second = server.state.writes[1]!.body as { maxUses: number; expiresAt: string };
  expect(second.maxUses).toBe(1);
  const days = (Date.parse(second.expiresAt) - Date.parse(NOW)) / 86_400_000;
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThan(30);
  await fresh.getByRole('button', { name: 'Đã gửi xong' }).click();
  await expect(codes.locator('.api-code-fresh')).toHaveCount(0);
  await expect(page.getByText(SECRETS[1]!)).toHaveCount(0);
  // Revoking asks first and says what it does.
  await first.getByRole('button', { name: 'Thu hồi' }).click();
  const ask = page.getByRole('dialog', { name: 'Thu hồi mã #5?' });
  await expect(ask).toContainText('Mã ngừng hoạt động ngay');
  await ask.getByRole('button', { name: 'Thu hồi mã' }).click();
  await expect(ask).toHaveCount(0);
  await expect(first).toContainText('Đã thu hồi');
  await expect(first.getByRole('button', { name: 'Thu hồi' })).toHaveCount(0);
  expect(server.state.writes.at(-1)).toEqual({
    call: 'POST /clans/3/website/access-codes/5/revoke',
    body: { version: 0 },
  });
  await expectPlainWords(page, 'access codes');
  await expectNoSideScroll(page);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('a code a guest used while the owner was looking is still revoked in one go', async ({
  page,
}) => {
  const server = pageServer(
    { isPublished: true, visibility: 'PROTECTED' },
    {
      codes: [
        {
          id: 4,
          version: 0,
          trustedIssuance: true,
          isActive: true,
          maxUses: 20,
          usedCount: 0,
          issuedAt: NOW,
          expiresAt: '2026-10-29T02:00:00.000000Z',
        },
      ],
    },
  );
  // A guest enters the code just before the owner's revocation reaches the server, so the code
  // has moved on to its next version since the list (read again every few seconds) last saw it.
  const revokeCall = 'POST /clans/3/website/access-codes/4/revoke';
  const revokeHere = server.handlers[revokeCall]!;
  server.handlers[revokeCall] = (route, call) => {
    if (server.state.codes[0]!.usedCount === 0)
      Object.assign(server.state.codes[0]!, { usedCount: 1, version: 1 });
    return revokeHere(route, call);
  };
  const traffic = await openEditor(page, server);
  const row = page.locator('.api-code-list > li').filter({ hasText: 'Mã #4' });
  await expect(row).toContainText('Đã dùng 0/20 lượt');
  await row.getByRole('button', { name: 'Thu hồi' }).click();
  const ask = page.getByRole('dialog', { name: 'Thu hồi mã #4?' });
  await ask.getByRole('button', { name: 'Thu hồi mã' }).click();
  await expect(ask).toHaveCount(0);
  await expect(row).toContainText('Đã thu hồi');
  await expect(row).toContainText('Đã dùng 1/20 lượt');
  expect(server.state.writes).toEqual([
    { call: 'POST /clans/3/website/access-codes/4/revoke', body: { version: 0 } },
    { call: 'POST /clans/3/website/access-codes/4/revoke', body: { version: 1 } },
  ]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('a guest entering a code shows in its count within seconds, without reloading the page', async ({
  page,
}) => {
  const server = pageServer(
    { isPublished: true, visibility: 'PROTECTED' },
    {
      codes: [
        {
          id: 4,
          version: 0,
          trustedIssuance: true,
          isActive: true,
          maxUses: 20,
          usedCount: 0,
          issuedAt: NOW,
          expiresAt: '2026-10-29T02:00:00.000000Z',
        },
      ],
    },
  );
  const traffic = await openEditor(page, server);
  const codes = page.locator('.api-codes');
  const row = codes.locator('.api-code-list > li').filter({ hasText: 'Mã #4' });
  await expect(row).toContainText('Đã dùng 0/20 lượt');
  // Something only this open page holds, which a reload would lose.
  await codes.getByLabel('Số lượt dùng').fill('7');
  // A guest enters the code on another device.
  Object.assign(server.state.codes[0]!, { usedCount: 1, version: 1 });
  await expect(row).toContainText('Đã dùng 1/20 lượt', { timeout: 10_000 });
  await expect(codes.getByLabel('Số lượt dùng')).toHaveValue('7');
  expect(writes(server)).toEqual([]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('taking the page down ends the codes given out so far, and the list says so', async ({
  page,
}) => {
  const server = pageServer(
    { isPublished: true, visibility: 'PROTECTED' },
    {
      codes: [
        {
          id: 4,
          version: 0,
          trustedIssuance: true,
          isActive: true,
          maxUses: 20,
          usedCount: 3,
          issuedAt: '2026-10-22T02:00:00.000000Z',
          expiresAt: '2026-10-29T02:00:00.000000Z',
        },
      ],
    },
  );
  const traffic = await openEditor(page, server);
  const codes = page.locator('.api-codes');
  const earlier = codes.locator('.api-code-list > li').filter({ hasText: 'Mã #4' });
  await expect(earlier).toContainText('Đang dùng');
  await expect(earlier).toContainText('Đã dùng 3/20 lượt');
  const title = page.getByLabel(/^Tên trang/);
  const original = await title.inputValue();
  await title.fill('Đổi tên trang đang dùng mã');
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Lưu và xuất bản lại?' });
  await expect(edit).toContainText('Mã truy cập đã cấp sẽ hết hiệu lực');
  await expect(edit.getByRole('button', { name: 'Lưu và xuất bản lại' })).toBeDisabled();
  await edit.getByRole('button', { name: 'Để sau' }).click();
  expect(writes(server)).toEqual([]);
  await title.fill(original);
  await page.getByRole('button', { name: 'Gỡ xuất bản' }).click();
  const ask = page.getByRole('dialog', { name: 'Gỡ xuất bản trang dòng họ?' });
  await expect(ask).toContainText('Mã truy cập đã cấp sẽ hết hiệu lực.');
  await ask.getByRole('button', { name: 'Gỡ xuất bản' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã gỡ xuất bản.' })).toContainText(
    'Mã truy cập đã cấp không còn dùng được.',
  );
  await expect(page.getByText('Xuất bản trang để tạo mã truy cập cho khách.')).toBeVisible();
  await page.getByRole('button', { name: 'Xuất bản trang', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Xuất bản trang dòng họ?', exact: true });
  await expect(publish).toContainText('thành viên dòng họ và người ngoài có mã truy cập');
  await publish.getByRole('checkbox', { name: /cả người ngoài có mã truy cập/ }).check();
  await publish.getByRole('button', { name: 'Xuất bản', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã xuất bản' })).toContainText(
    'Tạo mã truy cập ở mục “Địa chỉ trang” để mời khách.',
  );
  // The earlier code is still listed by the server, but a guest can no longer use it.
  await expect(earlier).toContainText('Hết hiệu lực');
  await expect(earlier.getByRole('button', { name: 'Thu hồi' })).toHaveCount(0);
  await expect(codes).toContainText('“Hết hiệu lực”: mã được cấp trước lần gỡ trang');
  // A code given out afterwards works.
  await codes.getByRole('button', { name: 'Tạo mã' }).click();
  await expect(codes.locator('.api-code-list > li').filter({ hasText: 'Mã #5' })).toContainText(
    'Đang dùng',
  );
  expect(writes(server)).toEqual([
    'POST /clans/3/website/unpublish',
    'POST /clans/3/website/publish',
    'POST /clans/3/website/access-codes',
  ]);
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});

test('when the system keeps public pages closed, the page stays as it was and says why', async ({
  page,
}) => {
  const server = pageServer({ isPublished: true }, { publicOpen: false });
  const v = server.state.site.version;
  const traffic = await openEditor(page, server);
  await page.getByRole('radio', { name: /Công khai/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Đổi người xem trang?' });
  await expect(dialog).toContainText('không cần đăng nhập');
  await dialog.getByRole('checkbox', { name: /bất kỳ ai có địa chỉ trang/ }).check();
  await dialog.getByRole('button', { name: 'Đổi người xem' }).click();
  await expect(dialog).toContainText('Hệ thống chưa cho phép trang công khai');
  await expect(dialog).toContainText('Người xem của trang chưa thay đổi.');
  // Taken down for the change, refused, and put back as it was at once.
  expect(server.state.writes).toEqual([
    { call: 'POST /clans/3/website/unpublish', body: { version: v } },
    {
      call: 'PATCH /clans/3/website',
      body: {
        version: v + 1,
        title: recordedSite.title,
        description: recordedSite.description,
        visibility: 'PUBLIC',
      },
    },
    {
      call: 'POST /clans/3/website/publish',
      body: { version: v + 1, acknowledgeAudienceDisclosure: true },
    },
  ]);
  await dialog.getByRole('button', { name: 'Để sau' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.api-website-status dd').last()).toHaveText('Nội bộ dòng họ');
  await expect(page.locator('.api-website-status h2 .badge')).toHaveText(
    'Đang hiển thị cho thành viên',
  );
  await expect(page.locator('.api-post-list > li').filter({ hasText: letter })).toContainText(
    'Đăng lúc',
  );
  await expectPlainWords(page, 'public refused');
  expect(traffic.misses).toEqual([]);
});

test('with sharing switched off, outside readers stay closed and the page says so plainly', async ({
  page,
}) => {
  const server = pageServer({}, { sharing: false });
  const traffic = await openEditor(page, server);
  for (const name of [/Công khai/, /Bằng mã truy cập/])
    await expect(page.getByRole('radio', { name })).toBeDisabled();
  await expect(page.locator('.api-audience-card .badge')).toHaveText(['Chưa bật', 'Chưa bật']);
  await expect(
    page.getByText('Chia sẻ trang ra ngoài dòng họ chưa được bật trên hệ thống này.'),
  ).toBeVisible();
  const guest = page.locator('.api-link-row').filter({ hasText: 'Địa chỉ cho khách' });
  await expect(guest).toContainText('Chia sẻ ra ngoài dòng họ chưa được bật trên hệ thống này.');
  await expect(guest.getByRole('button')).toHaveCount(0);
  await expect(page.locator('.api-codes')).toHaveCount(0);
  expect(writes(server)).toEqual([]);
  await expectPlainWords(page, 'sharing closed');
  expect(traffic.misses).toEqual([]);
  expect(traffic.unauthorized).toEqual([]);
});
