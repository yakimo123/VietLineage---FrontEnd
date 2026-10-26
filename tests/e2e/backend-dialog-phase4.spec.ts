import { expect, test, type Page } from '@playwright/test';
import {
  answer,
  envelope,
  go,
  paged,
  recording,
  serve,
  signIn,
  watchConsole,
} from '../support/stitch-replay';

/** Modal contracts with fictional intercepted API data; no backend or storage writes. */
test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API-mode intercepted contracts.',
);
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
const rec = recording('owner');
const exampleEvent = (rec.reads['/clans/3/events/1']!.body as { data: Record<string, unknown> })
  .data;
const imageBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
  'base64',
);

async function openGallery(page: Page) {
  const errors = watchConsole(page);
  const origin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173').origin;
  let downloads = 0;
  let mediaReads = 0;
  const mediaState = { status: 200, present: true };
  await page.route('**/phase4-modal-photo.png', (route) => {
    downloads += 1;
    return route.fulfill({ contentType: 'image/png', body: imageBytes });
  });
  const traffic = await serve(page, rec, {
    'GET /clans/3/events/1/media': async (route) => {
      mediaReads += 1;
      return route.fulfill({
        status: mediaState.status,
        json: envelope(
          mediaState.status,
          mediaState.status === 403
            ? null
            : paged(
                mediaState.present
                  ? [
                      {
                        id: 95,
                        mediaType: 'IMAGE',
                        mimeType: 'image/png',
                        fileSize: imageBytes.length,
                        createdAt: '2026-10-01T00:00:00Z',
                      },
                    ]
                  : [],
                12,
              ),
          mediaState.status === 403 ? 'ACCESS_DENIED' : undefined,
        ),
      });
    },
    'GET /clans/3/events/1/media/95/download': answer(200, {
      url: `${origin}/phase4-modal-photo.png`,
      httpMethod: 'GET',
      expiresAt: '2028-01-01T00:00:00Z',
      requiredHeaders: {},
    }),
  });
  await signIn(page, rec);
  await go(page, '/events/1');
  const thumbnail = page.locator('.api-media-thumb');
  await expect(thumbnail).toBeVisible();
  await expect
    .poll(() =>
      thumbnail.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBe(1);
  return {
    thumbnail,
    errors,
    traffic,
    downloads: () => downloads,
    mediaReads: () => mediaReads,
    mediaState,
  };
}

test('photo viewer keeps inside padding clicks open, cycles focus and returns focus after closing', async ({
  page,
}) => {
  const { thumbnail, errors, traffic } = await openGallery(page);
  await thumbnail.click();
  const dialog = page.getByRole('dialog', { name: 'Xem ảnh sự kiện', exact: true });
  await expect(dialog).toBeVisible();
  // Leave real inside padding around the one-pixel fixture, away from both image and close.
  await page.waitForTimeout(250);
  const box = (await dialog.boundingBox())!;
  await page.mouse.click(box.x + 4, box.y + 4);
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Đóng ảnh', exact: true });
  await close.focus();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(thumbnail).toBeFocused();
  await thumbnail.click();
  await expect(dialog).toBeVisible();
  const reopened = (await dialog.boundingBox())!;
  await page.mouse.click(Math.max(1, reopened.x - 20), reopened.y + 10);
  await expect(dialog).toBeHidden();
  await expect(thumbnail).toBeFocused();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('a cached event image still opens after leaving and revisiting the event', async ({
  page,
}) => {
  const { thumbnail, errors, traffic, downloads } = await openGallery(page);
  await go(page, '/account');
  await go(page, '/events/1');
  await expect(thumbnail).toBeVisible();
  await expect
    .poll(() =>
      thumbnail.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBe(1);
  await thumbnail.click();
  const viewer = page.getByRole('dialog', { name: 'Xem ảnh sự kiện', exact: true });
  await expect
    .poll(() => viewer.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth))
    .toBe(1);
  await viewer.getByRole('button', { name: 'Đóng ảnh' }).click();
  await expect(thumbnail).toBeFocused();
  expect(downloads()).toBe(1);
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

for (const outcome of ['denied', 'removed'] as const) {
  test(`an open photo is cleared when reconnect says its gallery is ${outcome}`, async ({
    page,
  }) => {
    const opened = await openGallery(page);
    await opened.thumbnail.click();
    const viewer = page.getByRole('dialog', { name: 'Xem ảnh sự kiện', exact: true });
    await expect(viewer).toBeVisible();
    if (outcome === 'denied') opened.mediaState.status = 403;
    else opened.mediaState.present = false;
    // A normal reconnect revalidates stale server reads; no query-cache or component bypass.
    await page.clock.setFixedTime(new Date(Date.parse(rec.meta.recordedAt) + 61_000));
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect.poll(opened.mediaReads).toBeGreaterThanOrEqual(2);
    await expect(viewer).toBeHidden();
    await expect(page.locator('.api-photo-viewer img')).toHaveCount(0);
    await expect(opened.thumbnail).toHaveCount(0);
    const gallery = page.locator('.event-materials-section');
    await expect(
      gallery.getByRole('heading', { name: 'Hình ảnh sự kiện', exact: true }),
    ).toBeFocused();

    opened.mediaState.status = 200;
    opened.mediaState.present = true;
    await page.clock.setFixedTime(new Date(Date.parse(rec.meta.recordedAt) + 122_000));
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect.poll(opened.mediaReads).toBeGreaterThanOrEqual(3);
    await expect(opened.thumbnail).toBeVisible();
    await expect(viewer).toBeHidden();
    await expect(page.locator('.api-photo-viewer img')).toHaveCount(0);
    await opened.thumbnail.click();
    await expect(viewer).toBeVisible();
    expect(opened.traffic.writes).toEqual([]);
    expect(opened.errors).toEqual([]);
  });
}

test('a pending confirmation stays locked through Escape and backdrop, then exposes the server error', async ({
  page,
}) => {
  const errors = watchConsole(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let writes = 0;
  await serve(page, rec, {
    'GET /clans/3/events/1': answer(200, { ...exampleEvent, status: 'DRAFT' }),
    'POST /clans/3/events/1/publish': async (route) => {
      writes += 1;
      await held;
      await route.fulfill({ status: 409, json: envelope(409, null, 'EVENT_VERSION_CONFLICT') });
    },
  });
  await signIn(page, rec);
  await go(page, '/events/1');
  const opener = page.getByRole('button', { name: 'Công bố sự kiện', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Công bố sự kiện?', exact: true });
  await dialog.getByRole('button', { name: 'Công bố', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled();
  await page.keyboard.press('Tab');
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Escape');
  const box = (await dialog.boundingBox())!;
  await page.mouse.click(Math.max(1, box.x - 20), box.y + 10);
  await expect(dialog).toBeVisible();
  expect(writes).toBe(1);
  release();
  await expect(dialog.locator('.workspace-problem')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Công bố', exact: true })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Để sau' }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  expect(writes).toBe(1);
  expect(errors).toEqual([]);
});

test('a long place sheet keeps actions reachable and retains its draft when discard is cancelled', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  const errors = watchConsole(page);
  const traffic = await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/events');
  const opener = page.getByRole('button', { name: 'Địa điểm', exact: true });
  await opener.click();
  let sheet = page.getByRole('dialog', { name: 'Địa điểm của dòng họ', exact: true });
  await sheet.getByRole('button', { name: 'Thêm địa điểm', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'Thêm địa điểm', exact: true });
  const name = sheet.getByLabel('Tên địa điểm *', { exact: true });
  await name.fill('Nhà thờ họ đang soạn');
  const submit = sheet.getByRole('button', { name: 'Thêm địa điểm', exact: true });
  await submit.scrollIntoViewIfNeeded();
  const bounds = (await submit.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(640);
  await page.keyboard.press('Escape');
  const guard = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?', exact: true });
  await expect(guard).toBeVisible();
  await guard.getByRole('button', { name: 'Tiếp tục chỉnh sửa', exact: true }).click();
  await expect(name).toHaveValue('Nhà thờ họ đang soạn');
  await sheet.getByRole('button', { name: 'Đóng', exact: true }).click();
  await guard.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('the main dialogs keep keyboard focus inside, close with Escape and give focus back', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1366, height: 640 });
  const errors = watchConsole(page);
  const plan = {
    id: 1,
    code: 'SANDBOX_30D',
    name: 'Gói 30 ngày',
    description: 'Gói thử nghiệm cho dòng họ.',
    price: 12000,
    currency: 'VND',
    durationDays: 30,
    maxTrees: 200,
    maxMembers: 200000,
    version: 4,
  };
  const free = {
    clanId: 3,
    planCode: 'FREE',
    startsAt: null,
    endsAt: null,
    maxTrees: 100,
    maxMembers: 100000,
  };
  const traffic = await serve(page, rec, {
    'GET /me/subscription-orders': answer(200, paged([])),
    'GET /subscriptions': answer(200, [plan]),
    'GET /clans/3/subscription': answer(200, free),
    'GET /clans/3/subscription/usage': answer(200, {
      subscription: free,
      treeCount: 1,
      memberCount: 15,
      treesExceeded: false,
      membersExceeded: false,
    }),
  });
  await signIn(page, rec);
  const draft = () =>
    page.locator('.api-post-list li').filter({ hasText: 'Lịch sử chi trưởng họ Lê Đình' });
  const sidebar = page.locator('aside.desktop-sidebar');
  const cases: [string, string, () => ReturnType<Page['locator']>][] = [
    [
      '/administration/public-page',
      'composer',
      () => page.getByRole('button', { name: 'Viết bài mới' }),
    ],
    [
      '/administration/public-page',
      'publish',
      () => draft().getByRole('button', { name: 'Đăng bài' }),
    ],
    ['/administration/public-page', 'remove', () => draft().getByRole('button', { name: 'Xóa' })],
    [
      '/requests',
      'report',
      () => page.locator('main').getByRole('button', { name: 'Gửi phản ánh' }),
    ],
    [
      '/family-records?member=9&tab=sources',
      'source',
      () => page.getByRole('button', { name: 'Thêm nguồn tư liệu' }),
    ],
    [
      '/donations',
      'donate',
      () => page.getByRole('button', { name: 'Chung tay với đợt này' }).first(),
    ],
    ['/subscription', 'plan', () => page.getByRole('button', { name: 'Mua gói này' }).first()],
    ['/dashboard', 'clans', () => sidebar.locator('.clan-switcher')],
    ['/dashboard', 'help', () => sidebar.getByRole('button', { name: 'Hỗ trợ' })],
  ];
  let last = '';
  for (const [path, name, opener] of cases) {
    await go(page, path);
    // A new screen takes keyboard focus to its content first (StitchShell); start from there.
    if (path !== last) await expect(page.locator('main')).toBeFocused();
    last = path;
    const button = opener();
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.locator('dialog[open]');
    await expect(dialog, name).toHaveCount(1);
    const inside = () => dialog.evaluate((element) => element.contains(document.activeElement));
    await expect.poll(inside, { message: `${name}: focus moves in` }).toBe(true);
    const keys = [...Array(12).fill('Tab'), 'Shift+Tab', 'Shift+Tab'];
    for (const [index, key] of keys.entries()) {
      const from = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90));
      await page.keyboard.press(key);
      expect(await inside(), `${name}: ${key} #${index} from ${from}`).toBe(true);
    }
    // Long content scrolls inside the dialog, which never runs past the window.
    const box = (await dialog.boundingBox())!;
    expect(box.y, name).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, name).toBeLessThanOrEqual(640);
    // A search field with its list open closes the list first (and keeps the dialog).
    const openList = await page.evaluate(
      () => document.activeElement?.getAttribute('aria-expanded') === 'true',
    );
    await page.keyboard.press('Escape');
    if (openList) {
      await expect(dialog, `${name}: list closes first`).toHaveCount(1);
      await page.keyboard.press('Escape');
    }
    await expect(dialog, name).toHaveCount(0);
    await expect(button, `${name}: focus returns`).toBeFocused();
  }
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('Tab from a member search moves on to the next field, not onto its closing list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 640 });
  const errors = watchConsole(page);
  const traffic = await serve(page, rec);
  await signIn(page, rec);
  await go(page, '/requests');
  await page.locator('main').getByRole('button', { name: 'Gửi phản ánh' }).click();
  const dialog = page.locator('dialog[open]');
  const search = dialog.getByRole('combobox', { name: 'Hồ sơ cần đối chiếu' });
  await search.focus();
  const list = dialog.getByRole('listbox');
  // Long enough to scroll: browsers would otherwise make the list itself a Tab stop.
  await expect(list.getByRole('option')).toHaveCount(8);
  expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await page.keyboard.press('Tab');
  await expect(dialog.locator('select').first()).toBeFocused();
  await expect(list).toHaveCount(0);
  await expect(dialog.locator('select').first()).toBeFocused();
  expect(traffic.writes).toEqual([]);
  expect(errors).toEqual([]);
});
