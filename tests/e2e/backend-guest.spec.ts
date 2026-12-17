import { expect, test, type Page } from '@playwright/test';

test.skip(
  process.env.PLAYWRIGHT_AUTH_API_AUDIT !== 'true',
  'Requires API-mode Vite; intercepted public contracts are not live BE/sharing evidence.',
);

async function expectContained(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await expect(page.locator('.api-guest-header')).toBeVisible();
  await expect(page.locator('.api-guest-footer')).toBeVisible();
}

test('shared member link has a safe Stitch guest frame, not a demo or private-member lookup', async ({
  page,
}) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 500, json: { errorCode: 'UNEXPECTED_TEST_REQUEST' } });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/public/members/vl-minh?v=1');
  await expect(page.getByRole('heading', { name: 'Hồ sơ chia sẻ chưa sẵn sàng' })).toBeVisible();
  await expect(page.getByText('Nguyễn Đình Minh', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Lưu phản ánh|Chia sẻ/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Đăng nhập để tìm hồ sơ' })).toHaveAttribute(
    'href',
    '/login?returnTo=%2Fmembers',
  );
  await expectContained(page);
  expect(
    await page.locator('.api-guest-state').evaluate((el) => getComputedStyle(el).animationName),
  ).toBe('none');
  await page.screenshot({ path: 'test-results/takeover-guest-member-desktop.png', fullPage: true });
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const [status, errorCode, heading] of [
  [503, 'WEBSITE_SHARING_UNAVAILABLE', 'Trang dòng họ chưa mở cho khách'],
  [403, 'ACCESS_DENIED', 'Trang này chỉ dành cho thành viên'],
  // Not found is also what a page shared by code answers without a code: the guest may enter one.
  [404, 'NOT_FOUND', 'Mở trang dòng họ'],
] as const) {
  test(`guest website handles ${status} without substituting a demo clan`, async ({ page }) => {
    const requests: string[] = [];
    await page.route('**/api/v1/**', (route) => {
      requests.push(new URL(route.request().url()).pathname);
      expect(route.request().headers()).not.toHaveProperty('authorization');
      return route.fulfill({ status, json: { errorCode } });
    });
    await page.goto('/families/ho-le-dinh');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Đăng nhập để xem' })).toHaveAttribute(
      'href',
      '/login?returnTo=%2Fwebsite',
    );
    await expect(page.getByText('Dòng họ Nguyễn Đình', { exact: true })).toHaveCount(0);
    // StrictMode may abort/remount a read in development; no other endpoint may be used.
    expect([...new Set(requests)]).toEqual(['/api/v1/public/clan-websites/ho-le-dinh']);
    await expectContained(page);
  });
}

test('guest posts load the next page and retain visible articles on a retryable paging failure', async ({
  page,
}) => {
  let failNextPage = true;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    expect(route.request().headers()).not.toHaveProperty('authorization');
    if (url.pathname === '/api/v1/public/clan-websites/ho-le-dinh')
      return route.fulfill({
        json: {
          status: 200,
          data: {
            slug: 'ho-le-dinh',
            title: 'Họ Lê Đình — dữ liệu kiểm thử',
            description: 'Câu chuyện gia đình từ dữ liệu thử.',
            theme: 'DEFAULT',
          },
        },
      });
    if (url.pathname.endsWith('/posts')) {
      const n = Number(url.searchParams.get('page'));
      if (n === 1 && failNextPage)
        return route.fulfill({ status: 500, json: { errorCode: 'INTERNAL_ERROR' } });
      return route.fulfill({
        json: {
          status: 200,
          data: {
            content: [
              {
                slug: `cau-chuyen-${n + 1}`,
                title: `Câu chuyện thứ ${n + 1}`,
                excerpt: 'Một bài viết của dòng họ.',
                publishedAt: '2026-10-21T09:00:00',
              },
            ],
            pageNumber: n,
            pageSize: 10,
            totalElements: 2,
            totalPages: 2,
            last: n === 1,
          },
        },
      });
    }
    return route.fulfill({ status: 404, json: { errorCode: 'UNEXPECTED_TEST_REQUEST' } });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/families/ho-le-dinh');
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Xem thêm bài viết' }).click();
  await expect(page.getByText('Chưa tải được các bài tiếp theo')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 1' })).toBeVisible();
  failNextPage = false;
  await page.getByRole('button', { name: /Thử lại/ }).click();
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 2' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xem thêm bài viết' })).toHaveCount(0);
  await page.screenshot({
    path: 'test-results/takeover-guest-website-desktop.png',
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

const CODE = 'Hq7v-R2mXw9TzL4pN8sJd6fHb3yGc5aEu1oWi_PlQrS';
const GUEST = '/api/v1/public/clan-websites/ho-le-dinh';

for (const theme of ['DEFAULT', 'CO_TRANG'] as const) {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    test(`guest section states stay inside their frames and retry in place (${theme}, ${viewport.width})`, async ({
      page,
    }, testInfo) => {
      const events = {
        path: '/events',
        label: 'Sự kiện dòng họ',
        heading: 'Sự kiện dòng họ',
        loading: 'Đang tải sự kiện…',
        recovered: 'Chưa có sự kiện nào được chia sẻ.',
      };
      const albums = {
        path: '/albums',
        label: 'Album dòng họ',
        heading: 'Album dòng họ',
        loading: 'Đang tải album…',
        recovered: 'Ảnh họp họ',
      };
      const detail = {
        ...albums,
        path: '/albums/7',
        recovered: 'Album chưa có ảnh có thể chia sẻ.',
      };
      const trees = {
        path: '/trees',
        label: 'Cây gia phả công khai',
        heading: 'Phả đồ dòng họ',
        loading: 'Đang tải cây gia phả…',
        recovered: 'Chưa có cây gia phả nào được chia sẻ cho khách.',
      };
      const album = { id: 7, name: 'Ảnh họp họ' };
      const retryPaths = new Set<string>();
      let respond: Promise<void>;
      await page.route(`**${GUEST}**`, async (route) => {
        const { pathname } = new URL(route.request().url());
        const path = pathname.slice(GUEST.length);
        const ok = (data: unknown) => route.fulfill({ json: { status: 200, data } });
        if (!path)
          return ok({
            slug: 'ho-le-dinh',
            title: 'Họ Lê Đình',
            description: 'Lời giới thiệu',
            theme,
          });
        if (path === '/posts')
          return ok({
            content: [],
            pageNumber: 0,
            pageSize: 10,
            totalElements: 0,
            totalPages: 0,
            last: true,
          });
        if (!retryPaths.has(path)) {
          await respond;
          return route.fulfill({
            status: 429,
            json: { status: 429, errorCode: 'WEBSITE_ACCESS_LIMIT' },
          });
        }
        if (path === '/albums') return ok([album]);
        if (path === '/albums/7') return ok({ ...album, images: { content: [], last: true } });
        return ok([]);
      });
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });

      const checkSpacing = async (state: ReturnType<Page['locator']>) => {
        await expect(state).toBeVisible({ timeout: 2_500 });
        const spacing = await state.evaluate((node) => {
          const site = node.closest('.api-clan-site')!.getBoundingClientRect();
          const content = node.getBoundingClientRect();
          const section = node.closest('.api-clan-site-block')!;
          const previousBlock =
            section.previousElementSibling ?? section.parentElement!.previousElementSibling!;
          const above = previousBlock.getBoundingClientRect();
          return {
            left: content.left - site.left,
            right: site.right - content.right,
            top: content.top - above.bottom,
          };
        });
        const minimumInset = viewport.width === 1280 ? 40 : 12;
        expect(Math.min(spacing.left, spacing.right)).toBeGreaterThanOrEqual(minimumInset);
        expect(spacing.top).toBeGreaterThanOrEqual(16);
        await expectContained(page);
      };

      for (const { tab, sections } of [
        { tab: '', sections: [events, albums] },
        { tab: '?tab=events', sections: [events] },
        { tab: '?tab=albums', sections: [albums] },
        { tab: '?tab=albums&album=7', sections: [detail] },
        { tab: '?tab=tree', sections: [trees] },
      ]) {
        retryPaths.clear();
        let release = () => {};
        respond = new Promise<void>((resolve) => {
          release = resolve;
        });
        try {
          await page.goto(`/families/ho-le-dinh${tab}`);
          for (const { label, heading, loading } of sections) {
            const section = page.getByRole('region', { name: label, exact: true });
            await checkSpacing(section.getByRole('status').filter({ hasText: loading }));
            await expect(
              section.getByRole('heading', { name: heading, exact: true }),
            ).toBeVisible();
            if (tab.includes('&album')) {
              await expect(section.getByRole('button', { name: 'Tất cả album' })).toBeVisible();
            }
          }
        } finally {
          release();
        }
        for (const { label, heading } of sections) {
          const section = page.getByRole('region', { name: label, exact: true });
          const problem = section.locator('.workspace-problem');
          await checkSpacing(problem);
          await expect(section.getByRole('heading', { name: heading, exact: true })).toBeVisible();
          await expect(problem).toContainText(/nhiều lượt mở/);
          if (tab.includes('&album')) {
            await expect(section.getByRole('button', { name: 'Tất cả album' })).toBeVisible();
          }
        }
        if (!tab || tab === '?tab=albums') {
          await page.screenshot({
            path: testInfo.outputPath(tab ? 'album-429.png' : 'home-429.png'),
            fullPage: true,
          });
        }
        for (const { label, path, recovered } of sections) {
          const section = page.getByRole('region', { name: label, exact: true });
          retryPaths.add(path);
          await section.getByRole('button', { name: 'Thử lại' }).click();
          await expect(section.getByText(recovered, { exact: true })).toBeVisible();
          await expect(section.locator('.workspace-problem')).toHaveCount(0);
        }
      }
    });
  }
}

test('a guest enters the code a clan sent, reads the page for a while, then is asked again', async ({
  page,
}) => {
  const calls: { method: string; path: string; grant?: string; signIn?: string; body?: unknown }[] =
    [];
  let tries = 0;
  // 10:00 in Vietnam; a reading window lasts until 10:15.
  await page.clock.install({ time: new Date('2026-10-23T03:00:00Z') });
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = request.headers();
    const body = request.postData() ? (request.postDataJSON() as { code?: string }) : undefined;
    calls.push({
      method: request.method(),
      path: `${url.pathname}${url.search}`,
      grant: headers['x-website-access-token'],
      signIn: headers.authorization,
      body,
    });
    if (request.method() === 'POST' && url.pathname === `${GUEST}/access`) {
      tries += 1;
      if (tries === 2)
        return route.fulfill({
          status: 429,
          json: { status: 429, errorCode: 'WEBSITE_ACCESS_LIMIT' },
        });
      if (body?.code !== CODE)
        return route.fulfill({
          status: 404,
          json: { status: 404, errorCode: 'RESOURCE_NOT_FOUND' },
        });
      return route.fulfill({
        json: {
          status: 200,
          data: { accessToken: 'reading-window-1', expiresAt: '2026-10-23T03:15:00Z' },
        },
      });
    }
    // Without a valid window the server answers as if the page did not exist.
    if (headers['x-website-access-token'] !== 'reading-window-1')
      return route.fulfill({ status: 404, json: { status: 404, errorCode: 'RESOURCE_NOT_FOUND' } });
    if (url.pathname === GUEST)
      return route.fulfill({
        json: {
          status: 200,
          data: {
            slug: 'ho-le-dinh',
            title: 'Họ Lê Đình — dữ liệu kiểm thử',
            description: 'Câu chuyện gia đình từ dữ liệu thử.',
            theme: 'DEFAULT',
          },
        },
      });
    if (url.pathname === `${GUEST}/posts`)
      return route.fulfill({
        json: {
          status: 200,
          data: {
            content: [
              {
                slug: 'cau-chuyen-1',
                title: 'Câu chuyện thứ 1',
                excerpt: 'Một bài viết của dòng họ.',
                publishedAt: '2026-10-21T09:00:00Z',
              },
            ],
            pageNumber: 0,
            pageSize: 10,
            totalElements: 1,
            totalPages: 1,
            last: true,
          },
        },
      });
    return route.fulfill({ status: 404, json: { errorCode: 'UNEXPECTED_TEST_REQUEST' } });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/families/ho-le-dinh');
  await expect(page.getByRole('heading', { name: 'Mở trang dòng họ' })).toBeVisible();
  // The field's name also carries its explanation once one is shown.
  const field = page.getByLabel('Mã truy cập');
  const open = page.getByRole('button', { name: 'Mở trang', exact: true });
  const exchanges = () => calls.filter((call) => call.method === 'POST');

  // A malformed code is explained on the spot, without asking the server.
  await field.fill('abc-123');
  await open.click();
  await expect(page.getByText(/Mã truy cập gồm 43 chữ cái/)).toBeVisible();
  expect(exchanges()).toHaveLength(0);
  // A wrong code, then too many tries, are each said plainly.
  await field.fill('Z'.repeat(43));
  await open.click();
  await expect(page.getByRole('alert')).toContainText('Mã chưa đúng, đã hết hạn');
  await field.fill(CODE);
  await open.click();
  await expect(page.getByRole('alert')).toContainText('chờ khoảng một phút');
  // The whole invitation may be pasted: only the code is kept.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(
    (code) =>
      navigator.clipboard.writeText(
        `Mời bạn xem trang dòng họ “Họ Lê Đình”: http://127.0.0.1/families/ho-le-dinh\nMã truy cập: ${code}\nMã dùng được 20 lần.`,
      ),
    CODE,
  );
  await field.fill('');
  await field.focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(field).toHaveValue(CODE);
  await open.click();

  await expect(page.getByRole('heading', { name: 'Họ Lê Đình — dữ liệu kiểm thử' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Câu chuyện thứ 1' })).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'Bạn đang xem bằng mã truy cập' }),
  ).toContainText('đến 10:15');
  expect(exchanges().map((call) => call.body)).toEqual([
    { code: 'Z'.repeat(43) },
    { code: CODE },
    { code: CODE },
  ]);
  // Reads carry the window in its own header only: never a sign-in, never the address.
  expect(calls.every((call) => call.signIn === undefined)).toBe(true);
  expect(
    calls.filter((call) => call.grant === 'reading-window-1').map((call) => call.path),
  ).toEqual(expect.arrayContaining([GUEST, `${GUEST}/posts?page=0&size=10`]));
  expect(calls.some((call) => /reading-window|Hq7v/.test(call.path))).toBe(false);
  expect(page.url()).toBe(`${new URL(page.url()).origin}/families/ho-le-dinh`);
  const kept = await page.evaluate(
    () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }),
  );
  expect(kept).not.toContain('reading-window-1');
  expect(kept).not.toContain(CODE);
  await expectContained(page);

  // At the end of the window the page asks for the code again and shows nothing more.
  await page.clock.fastForward('15:01');
  await expect(page.getByRole('heading', { name: 'Cần nhập lại mã truy cập' })).toBeVisible();
  await expect(page.getByText('Câu chuyện thứ 1')).toHaveCount(0);
  await expect(page.getByLabel('Mã truy cập')).toHaveValue('');
  await expectContained(page);
});
