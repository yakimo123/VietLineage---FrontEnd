import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  type Handler,
} from '../support/stitch-replay';

/** Fictional intercepted contracts only. These tests do not enable the report policy or write to BE. */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'API-mode intercepted contracts only; not evidence that report intake is released.',
);
test.use({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

/** Observe the helper's real confirmation animations without replacing their playback. */
async function watchConfirmations(page: Page) {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __contentConfirmations: string[] }).__contentConfirmations = calls;
    const native = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (
        this.matches('[data-list-key]') &&
        this.closest('[data-post-results], [data-request-results]') &&
        Array.isArray(frames) &&
        frames.some((frame) => frame.boxShadow !== undefined)
      )
        calls.push(this.getAttribute('data-list-key')!);
      return native.call(this, frames, options);
    };
  });
}
const confirmations = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __contentConfirmations: string[] }).__contentConfirmations,
  );

type Post = {
  id: number;
  websiteId: number;
  authorId: number;
  slug: string;
  title: string;
  content: string;
  excerpt: string;
  status: 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
  version: number;
  publishedAt: string | null;
};
const rec = recording('owner');
const siteId = (rec.reads['/clans/3/website']!.body as { data: { id: number } }).data.id;
const draft = (id = 71): Post => ({
  id,
  websiteId: siteId,
  authorId: rec.meta.user.id,
  slug: `cau-chuyen-gia-dinh-${id}`,
  title: `Câu chuyện gia đình ${id}`,
  content: 'Nội dung bản nháp để cùng lưu giữ ký ức gia đình.',
  excerpt: 'Một ký ức trong gia đình.',
  status: 'DRAFT',
  version: 1,
  publishedAt: null,
});
const postRow = (page: Page, id = 71) =>
  page.locator(`[data-post-results] > [data-list-key="${id}"]`);
const requestRow = (page: Page, id = 30) =>
  page.locator(`[data-request-results] > [data-list-key="report:${id}"]`);
const postsRead =
  (read: () => Post[]): Handler =>
  (route, call) => {
    const status = call.query.get('status');
    return route.fulfill({
      json: envelope(
        200,
        paged(
          read().filter((post) => !status || post.status === status),
          10,
        ),
      ),
    });
  };

test('a saved draft highlights only its returned row after the delayed list read, once', async ({
  page,
}) => {
  await watchConfirmations(page);
  let post = draft();
  const other = draft(72);
  const saving = deferred();
  const reading = deferred();
  let saved = false;
  let refreshes = 0;
  const traffic = await serve(page, rec, {
    'GET /clans/3/website/posts': async (route, call) => {
      if (saved) {
        refreshes++;
        await reading.promise;
      }
      await postsRead(() => [post, other])(route, call);
    },
    'GET /clans/3/website/posts/71': (route) => route.fulfill({ json: envelope(200, post) }),
    'PATCH /clans/3/website/posts/71': async (route, call) => {
      await saving.promise;
      post = { ...post, ...(call.body as Partial<Post>), version: 2 };
      saved = true;
      await route.fulfill({ json: envelope(200, post) });
    },
  });
  await signIn(page, rec);
  await go(page, '/administration/public-page');
  const row = postRow(page);
  await row.scrollIntoViewIfNeeded();
  const original = await row.elementHandle();
  await row.getByRole('button', { name: 'Sửa', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sửa bài viết', exact: true });
  await dialog.getByLabel(/^Tiêu đề/).fill('Bản nháp đã sửa từ máy chủ');
  await dialog.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled();
  await expect(row).toContainText(draft().title);
  expect(await confirmations(page)).toEqual([]);
  await expect(page.locator('.admin-feedback')).toHaveCount(0);
  saving.release();
  await expect.poll(() => refreshes).toBeGreaterThan(0);
  await expect(page.locator('[data-post-results]')).toHaveAttribute('aria-busy', 'true');
  await expect(row).toContainText(draft().title);
  expect(await confirmations(page)).toEqual([]);
  reading.release();
  await expect(row).toContainText('Bản nháp đã sửa từ máy chủ');
  await expect(row).toContainText('Bản nháp');
  await expect(page.locator('.admin-feedback')).toContainText(
    'Đã lưu bài “Bản nháp đã sửa từ máy chủ” (bản nháp).',
  );
  await expect.poll(() => confirmations(page)).toEqual(['71']);
  expect(await row.evaluate((element, previous) => element === previous, original)).toBe(true);
  await page.getByRole('radio', { name: /Bản nháp/ }).click();
  await page.getByRole('radio', { name: /Đã ẩn/ }).click();
  await expect(page.locator('[data-post-results]')).toHaveCount(0);
  await page.getByRole('radio', { name: /Tất cả/ }).click();
  await expect(row).toContainText(post.title);
  expect(await confirmations(page)).toEqual(['71']);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'PATCH /clans/3/website/posts/71',
  ]);
  expect(traffic.misses).toEqual([]);
});

test('refused draft save and publication keep the form and never highlight or claim success', async ({
  page,
}) => {
  await watchConfirmations(page);
  const post = draft();
  const traffic = await serve(page, rec, {
    'GET /clans/3/website/posts': postsRead(() => [post]),
    'GET /clans/3/website/posts/71': answer(200, post),
    'PATCH /clans/3/website/posts/71': answer(409, null, 'POST_VERSION_CONFLICT'),
    'POST /clans/3/website/posts/71/publish': answer(403, null, 'ACCESS_DENIED'),
  });
  await signIn(page, rec);
  await go(page, '/administration/public-page');
  const row = postRow(page);
  await row.getByRole('button', { name: 'Sửa', exact: true }).click();
  const composer = page.getByRole('dialog', { name: 'Sửa bài viết', exact: true });
  const title = composer.getByLabel(/^Tiêu đề/);
  await title.fill('Bản đang sửa cần được giữ lại');
  await composer.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  await expect(composer.getByRole('alert')).toBeVisible();
  await expect(title).toHaveValue('Bản đang sửa cần được giữ lại');
  await expect(row).toContainText(post.title);
  expect(await confirmations(page)).toEqual([]);
  await expect(page.locator('.admin-feedback')).toHaveCount(0);
  await composer.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' })
    .getByRole('button', { name: 'Bỏ thay đổi', exact: true })
    .click();
  await expect(composer).toHaveCount(0);
  await row.getByRole('button', { name: 'Đăng bài', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Đăng bài cho thành viên', exact: true });
  await expect(publish.getByRole('button', { name: 'Đăng bài', exact: true })).toBeDisabled();
  await publish.getByRole('checkbox').check();
  await publish.getByRole('button', { name: 'Đăng bài', exact: true }).click();
  await expect(publish.getByRole('alert')).toBeVisible();
  await expect(row).toContainText('Bản nháp');
  await expect(page.locator('.admin-feedback')).toHaveCount(0);
  expect(await confirmations(page)).toEqual([]);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'PATCH /clans/3/website/posts/71',
    'POST /clans/3/website/posts/71/publish',
  ]);
  expect(traffic.misses).toEqual([]);
});

test('publication changes the server status with acknowledgement and remains usable with reduced motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchConfirmations(page);
  let post = draft();
  const publishing = deferred();
  const traffic = await serve(page, rec, {
    'GET /clans/3/website/posts': postsRead(() => [post]),
    'POST /clans/3/website/posts/71/publish': async (route) => {
      await publishing.promise;
      post = { ...post, status: 'PUBLISHED', version: 2, publishedAt: '2026-10-25T08:00:00Z' };
      await route.fulfill({ json: envelope(200, post) });
    },
  });
  await signIn(page, rec);
  await go(page, '/administration/public-page');
  const row = postRow(page);
  await row.getByRole('button', { name: 'Đăng bài', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Đăng bài cho thành viên', exact: true });
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Đăng bài', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Đang đăng…' })).toBeDisabled();
  await expect(row).toContainText('Bản nháp');
  await expect(page.locator('.admin-feedback')).toHaveCount(0);
  publishing.release();
  await expect(row).toContainText('Đã đăng');
  await expect(page.locator('.admin-feedback')).toContainText(`Đã đăng bài “${post.title}”.`);
  await expect(row.getByRole('button', { name: 'Ẩn bài', exact: true })).toBeEnabled();
  expect(await confirmations(page)).toEqual([]);
  expect(traffic.writes[0]?.body).toEqual({ version: 1, acknowledgeAudienceDisclosure: true });
  expect(traffic.misses).toEqual([]);
});

const receipt = (id = 30) => ({
  id,
  version: 1,
  status: 'PENDING',
  submittedAt: '2026-10-25T08:00:00Z',
  updatedAt: '2026-10-25T08:00:00Z',
  reviewAvailability: 'AVAILABLE',
});
const submittedContent = {
  target: { type: 'CLAN_WEBSITE' },
  reasonCode: 'CONTENT_INACCURACY',
  description: 'Tư liệu của dòng họ cần đối chiếu thêm.',
  concernsOwner: false,
};
const memberSite = answer(200, {
  slug: 'ho-le-dinh-trinh-dien',
  title: 'Trang dòng họ',
  description: 'Trang nội bộ.',
  theme: 'DEFAULT',
});

test('a report appears in my tab and highlights its returned ID only after both confirmations', async ({
  page,
}) => {
  await watchConfirmations(page);
  const sending = deferred();
  const reading = deferred();
  let sent = false;
  let refreshes = 0;
  const traffic = await serve(page, rec, {
    'GET /clans/3/website/content': memberSite,
    'GET /reports/me': async (route) => {
      if (sent) {
        refreshes++;
        await reading.promise;
      }
      await route.fulfill({ json: envelope(200, paged(sent ? [receipt()] : [], 12)) });
    },
    'GET /reports/me/30': answer(200, { ...receipt(), submittedContent }),
    'POST /clans/3/reports': async (route) => {
      await sending.promise;
      sent = true;
      await route.fulfill({ json: envelope(200, receipt()) });
    },
  });
  await signIn(page, rec);
  await go(page, '/requests?tab=proposals');
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByText('Trang dòng họ', { exact: true }).click();
  await dialog.getByLabel('Điều bạn thấy chưa đúng').fill(submittedContent.description);
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Đang gửi…' })).toBeDisabled();
  expect(await confirmations(page)).toEqual([]);
  await expect(page.locator('.api-request-notice')).toHaveCount(0);
  sending.release();
  await expect.poll(() => refreshes).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'Phản ánh của tôi', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(requestRow(page)).toHaveCount(0);
  expect(await confirmations(page)).toEqual([]);
  reading.release();
  await expect(requestRow(page)).toContainText(submittedContent.description);
  await expect(page.locator('.api-request-notice')).toContainText('Đã gửi phản ánh.');
  await expect.poll(() => confirmations(page)).toEqual(['report:30']);
  await page.getByRole('button', { name: 'Đề xuất chỉnh sửa', exact: true }).click();
  await expect(requestRow(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Phản ánh của tôi', exact: true }).click();
  await expect(requestRow(page)).toContainText(submittedContent.description);
  expect(await confirmations(page)).toEqual(['report:30']);
  expect(traffic.writes.map((call) => `${call.method} ${call.path}`)).toEqual([
    'POST /clans/3/reports',
  ]);
  expect(traffic.misses).toEqual([]);
});

test('review success highlights the updated report, while a refused conclusion retains its note', async ({
  page,
}) => {
  await watchConfirmations(page);
  let current = receipt();
  let started = false;
  let refreshes = 0;
  const starting = deferred();
  const reading = deferred();
  const detail: Handler = (route) =>
    route.fulfill({
      json: envelope(200, {
        ...current,
        submittedContent,
        review: {
          reviewerId: started ? rec.meta.user.id : null,
          startedAt: started ? '2026-10-25T08:10:00Z' : null,
          submittedTargetVersion: 7,
          reviewedTargetVersion: 7,
          currentTargetVersion: 7,
        },
      }),
    });
  const traffic = await serve(page, rec, {
    'GET /clans/3/reports': async (route) => {
      if (started) {
        refreshes++;
        await reading.promise;
      }
      await route.fulfill({
        json: envelope(
          200,
          paged([{ ...current, contentAvailable: true, ...submittedContent }], 12),
        ),
      });
    },
    'GET /clans/3/reports/30': detail,
    'POST /clans/3/reports/30/start-review': async (route) => {
      await starting.promise;
      started = true;
      current = { ...current, status: 'REVIEWING', version: 2 };
      await route.fulfill({ json: envelope(200, current) });
    },
    'POST /clans/3/reports/30/conclusion': answer(409, null, 'REPORT_TARGET_CHANGED'),
  });
  await signIn(page, rec);
  await go(page, '/requests?tab=queue');
  const row = requestRow(page);
  await row.getByRole('button', { name: 'Nhận xem xét', exact: true }).click();
  const startDialog = page.getByRole('dialog', { name: 'Nhận xem xét phản ánh', exact: true });
  await startDialog.getByRole('button', { name: 'Nhận xem xét', exact: true }).click();
  await expect(startDialog.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled();
  await expect(row).toContainText('Chờ xem xét');
  expect(await confirmations(page)).toEqual([]);
  starting.release();
  await expect.poll(() => refreshes).toBeGreaterThan(0);
  await expect(row).toContainText('Chờ xem xét');
  expect(await confirmations(page)).toEqual([]);
  reading.release();
  await expect(row).toContainText('Đang xem xét');
  await expect.poll(() => confirmations(page)).toEqual(['report:30']);
  await row.getByRole('button', { name: 'Kết luận', exact: true }).click();
  const conclude = page.getByRole('dialog', { name: 'Kết luận phản ánh', exact: true });
  const note = conclude.getByLabel('Ghi chú cho người gửi');
  await note.fill('Chưa đủ tư liệu để kết luận chính xác.');
  await conclude.getByRole('button', { name: 'Lưu kết luận', exact: true }).click();
  await expect(conclude.getByRole('alert')).toContainText('Nội dung được phản ánh vừa thay đổi');
  await expect(note).toHaveValue('Chưa đủ tư liệu để kết luận chính xác.');
  await expect(row).toContainText('Đang xem xét');
  expect(await confirmations(page)).toEqual(['report:30']);
  await expect(page.locator('.api-request-notice')).not.toContainText('Đã lưu kết quả xem xét.');
  expect(traffic.misses).toEqual([]);
});

test('closed report intake remains unavailable and never produces success motion', async ({
  page,
}) => {
  await watchConfirmations(page);
  const traffic = await serve(page, rec, {
    'GET /clans/3/website/content': memberSite,
    'POST /clans/3/reports': answer(503, null, 'REPORT_POLICY_UNAVAILABLE'),
  });
  await signIn(page, rec);
  await go(page, '/requests');
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByText('Trang dòng họ', { exact: true }).click();
  await dialog.getByLabel('Điều bạn thấy chưa đúng').fill(submittedContent.description);
  await dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(dialog.getByText('Gửi phản ánh trực tuyến đang hoàn thiện')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Gửi phản ánh', exact: true })).toHaveCount(0);
  await expect(dialog.getByLabel('Điều bạn thấy chưa đúng')).toHaveValue(
    submittedContent.description,
  );
  await expect(page.locator('.api-request-notice')).toHaveCount(0);
  expect(await confirmations(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await page.getByRole('button', { name: 'Gửi phản ánh', exact: true }).click();
  await expect(
    page.locator('dialog[open]').getByText('Gửi phản ánh trực tuyến đang hoàn thiện'),
  ).toBeVisible();
  expect(traffic.writes).toHaveLength(1);
  expect(traffic.misses).toEqual([]);
});
