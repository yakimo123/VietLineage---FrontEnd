import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { uiLogin } from '../support/live-backend';
import { openTreeTool } from '../support/tree-tools';

test.skip(
  process.env.PLAYWRIGHT_TREE_EDITOR_LIVE !== 'true',
  'Opt-in only for the separately owned H2 18081, fictional SMTP 1026/18082 and FE preview 5260.',
);
// Auth traffic and OTPs are never recorded. The tree-only describe below opts into a software
// browser video using a public fictional fixture. It is not native Windows screen recording.
test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'reduce',
});
test.setTimeout(150_000);

test.beforeAll(async ({ baseURL, request }) => {
  if (new URL(baseURL ?? '').origin !== 'http://127.0.0.1:5260')
    throw new Error('Use the separately owned H2-mode preview at 127.0.0.1:5260.');
  const health = await request.get('http://127.0.0.1:18081/actuator/health', { maxRedirects: 0 });
  expect(health.status(), 'Owned H2 health status').toBe(200);
  expect((await health.json()).status, 'Owned H2 health').toBe('UP');
});

const card = (page: Page, name: string) =>
  page.locator('.api-tree-person').filter({ hasText: name });
const topOf = (element: Locator) =>
  element.evaluate((node) => parseFloat((node as HTMLElement).style.top));

async function closeMemberMenu(page: Page) {
  if (await page.getByRole('menu').count()) await page.keyboard.press('Escape');
}

test.describe('real tree data and shared editing tools', () => {
  test('real H2 menu, exact union parentage, arrangement, appearance and PNG/PDF preserve server facts', async ({
    browser,
  }, testInfo) => {
    const context = await browser.newContext({
      baseURL: 'http://127.0.0.1:5260',
      viewport: { width: 1440, height: 1000 },
      reducedMotion: 'reduce',
      recordVideo: { dir: testInfo.outputDir, size: { width: 1440, height: 1000 } },
    });
    context.setDefaultTimeout(15_000);
    const page = await context.newPage();
    try {
      const errors: string[] = [];
      const writes: string[] = [];
      let graphReads = 0;
      const graphs: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (request) => {
        const path = new URL(request.url()).pathname;
        if (!path.startsWith('/api/v1/')) return;
        if (
          request.method() !== 'GET' &&
          !['/api/v1/auth/login', '/api/v1/auth/logout', '/api/v1/users/me/activity'].includes(path)
        )
          writes.push(`${request.method()} ${path}`);
        if (path.endsWith('/graph')) graphReads += 1;
      });
      page.on('response', async (response) => {
        const path = new URL(response.url()).pathname;
        if (response.ok() && path.endsWith('/family-trees/1/graph')) {
          // Read only genealogy facts, never authentication response bodies/headers.
          const body = await response.json();
          graphs.push(JSON.stringify(body.data));
        }
      });

      await uiLogin(
        page,
        'fe-preview-owner@example.test',
        'TestVietLineage2026!',
        'Dòng họ Nguyễn — dữ liệu thử',
      );
      await page.locator('.desktop-sidebar a[href="/tree"]').click();
      await expect(page.locator('.api-tree-person')).toHaveCount(5);
      await expect(page.locator('.tree-marriage-line')).toHaveCount(2);
      await expect(page.locator('.tree-marriage-line.is-ended')).toHaveCount(1);
      await expect.poll(() => graphs.length).toBeGreaterThan(0);
      const originalGraph = graphs[0]!;

      await card(page, 'Nguyễn Minh Quân').click();
      await expect(page.getByRole('menu', { name: 'Nguyễn Minh Quân', exact: true })).toBeVisible();
      const detail = page.locator('.genealogy-member-panel');
      await expect(
        detail.getByRole('button', { name: 'Trần Thị Ngọc', exact: true }),
      ).toBeVisible();
      await expect(detail.getByRole('button', { name: 'Lê Thị Lan', exact: true })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: 'Thêm con', exact: true })).toBeVisible();
      await closeMemberMenu(page);
      await card(page, 'Nguyễn Gia Bảo').click();
      await expect(detail.getByRole('button', { name: 'Lê Thị Lan', exact: true })).toBeVisible();
      await expect(detail.getByRole('button', { name: 'Trần Thị Ngọc', exact: true })).toHaveCount(
        0,
      );
      await page.screenshot({
        path: testInfo.outputPath('live-h2-member-menu.png'),
        fullPage: true,
      });
      await closeMemberMenu(page);

      await openTreeTool(page, 'Sắp xếp bố cục');
      const child = card(page, 'Nguyễn Gia Bảo');
      const originalTop = await topOf(child);
      const grip = page.getByRole('button', { name: 'Di chuyển Nguyễn Gia Bảo', exact: true });
      await grip.focus();
      await grip.press('Shift+ArrowDown');
      await expect.poll(() => topOf(child)).toBeGreaterThan(originalTop + 10);
      await expect(page.getByRole('status').filter({ hasText: 'Đã đổi vị trí' })).toBeVisible();
      await expect(page.getByRole('menu')).toHaveCount(0);
      await page.getByRole('button', { name: 'Hoàn tác vị trí', exact: true }).click();
      await expect.poll(() => topOf(child)).toBe(originalTop);
      await page.getByRole('button', { name: 'Làm lại vị trí', exact: true }).click();
      await expect.poll(() => topOf(child)).toBeGreaterThan(originalTop + 10);
      await page.getByRole('button', { name: 'Tự sắp xếp', exact: true }).click();
      await expect.poll(() => topOf(child)).toBe(originalTop);

      await grip.scrollIntoViewIfNeeded();
      const handle = (await grip.boundingBox())!;
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(handle.x + handle.width / 2 + 72, handle.y + handle.height / 2 + 64, {
        steps: 8,
      });
      await page.mouse.up();
      await expect.poll(() => topOf(child)).toBeGreaterThan(originalTop + 10);
      await expect(page.getByRole('menu')).toHaveCount(0);
      await page.screenshot({
        path: testInfo.outputPath('live-h2-arranged-tree.png'),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Tự sắp xếp', exact: true }).click();
      await expect.poll(() => topOf(child)).toBe(originalTop);
      await page.getByRole('button', { name: 'Xong sắp xếp', exact: true }).click();

      await openTreeTool(page, 'Giao diện cây');
      const appearance = page.getByRole('dialog', { name: 'Giao diện cây', exact: true });
      await appearance.getByLabel('Màu nền cây', { exact: true }).fill('#f1ead9');
      await appearance.getByLabel('Họa tiết', { exact: true }).selectOption('plain');
      await appearance.getByLabel('Phông chữ', { exact: true }).selectOption('noto-serif');
      await appearance.getByLabel('Cỡ chữ', { exact: true }).selectOption('18');
      await appearance.getByRole('button', { name: 'Lưu giao diện', exact: true }).click();
      await expect(appearance).toHaveCount(0);
      await expect
        .poll(() => child.evaluate((el) => parseFloat((el as HTMLElement).style.width)))
        .toBeGreaterThan(250);
      await page.getByRole('button', { name: 'Vừa màn hình', exact: true }).click();
      await page.screenshot({
        path: testInfo.outputPath('live-h2-appearance.png'),
        fullPage: true,
      });

      const readsBeforeExport = graphReads;
      await openTreeTool(page, 'Xuất sơ đồ');
      const exporter = page.getByRole('dialog', { name: 'Xuất sơ đồ gia phả', exact: true });
      await expect(
        exporter.getByRole('img', { name: 'Bản xem trước sơ đồ gia phả sẽ xuất' }),
      ).toBeVisible();
      await expect(exporter.getByRole('alert')).toHaveCount(0);
      const pngReady = page.waitForEvent('download', { timeout: 60_000 });
      await exporter.getByRole('button', { name: 'Tải ảnh PNG', exact: true }).click();
      const png = await pngReady;
      const pngPath = testInfo.outputPath('tree-live.png');
      await png.saveAs(pngPath);
      const pngBytes = await readFile(pngPath);
      expect(pngBytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(pngBytes.readUInt32BE(16)).toBeGreaterThan(500);
      await expect(
        exporter.getByRole('button', { name: 'Tải ảnh PNG', exact: true }),
      ).toBeEnabled();

      await exporter.getByRole('radio', { name: 'Tài liệu PDF', exact: true }).check();
      await exporter.getByLabel('Khổ giấy', { exact: true }).selectOption('a4');
      await exporter.getByLabel('Cách chia trang', { exact: true }).selectOption('fit');
      const pdfReady = page.waitForEvent('download', { timeout: 60_000 });
      await exporter.getByRole('button', { name: 'Tải PDF', exact: true }).click();
      const pdf = await pdfReady;
      const pdfPath = testInfo.outputPath('tree-live.pdf');
      await pdf.saveAs(pdfPath);
      const pdfBytes = await readFile(pdfPath);
      expect(pdfBytes.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdfBytes.byteLength).toBeGreaterThan(10_000);
      await expect(exporter.getByRole('button', { name: 'Tải PDF', exact: true })).toBeEnabled();
      await expect.poll(() => graphReads).toBeGreaterThanOrEqual(readsBeforeExport + 4);
      await expect.poll(() => graphs.length).toBeGreaterThanOrEqual(5);
      expect(
        graphs.every((current) => current === originalGraph),
        'Presentation actions preserve real server graph facts',
      ).toBe(true);
      const presentationPut = expect.stringMatching(
        /^PUT \/api\/v1\/family-trees\/\d+\/presentation$/,
      );
      expect(writes, 'Only layout and appearance are saved').toEqual([
        presentationPut,
        presentationPut,
      ]);
      expect(errors).toEqual([]);
      await testInfo.attach('live-tree-editor-evidence', {
        body: Buffer.from(
          JSON.stringify(
            {
              backendSource: 'a0d90c4',
              environment: 'owned-loopback-H2',
              graphReads,
              graphSnapshots: graphs.length,
              graphFactsUnchanged: graphs.every((current) => current === originalGraph),
              presentationWrites: writes.length,
              pngBytes: pngBytes.byteLength,
              pdfBytes: pdfBytes.byteLength,
              consoleErrors: errors.length,
            },
            null,
            2,
          ),
        ),
        contentType: 'application/json',
      });
      await page.screenshot({
        path: testInfo.outputPath('live-h2-export-complete.png'),
        fullPage: true,
      });
    } finally {
      await context.close();
      const video = page.video();
      if (video)
        await testInfo.attach('live-h2-software-browser-video', {
          path: await video.path(),
          contentType: 'video/webm',
        });
    }
  });
});

test('real registration and test SMTP retain email through OTP verification and normal login', async ({
  page,
  request,
}) => {
  const email = `fe-${randomUUID().replaceAll('-', '').slice(0, 16)}@example.test`;
  const password = 'TreeHandoffLive2026!';
  await page.goto('/register?returnTo=%2Ftree');
  await page.getByLabel('Họ và tên', { exact: true }).fill('Người kiểm tra xác minh — dữ liệu giả');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email.toUpperCase());
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(password);
  await page.locator('#register-terms').check();
  const registered = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/auth/register',
  );
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  expect((await registered).status(), 'Real registration status').toBe(201);
  await expect(page).toHaveURL(/\/verify-email/);
  await expect(page.getByLabel('Địa chỉ email đã đăng ký')).toHaveValue(email);
  await expect(page.getByLabel('Mã xác minh 6 chữ số')).toBeFocused();
  let code = '';
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `http://127.0.0.1:18082/otp?email=${encodeURIComponent(email)}`,
          { maxRedirects: 0 },
        );
        if (response.status() !== 200) return false;
        const body = await response.json();
        if (!/^\d{6}$/.test(body.otp ?? '')) return false;
        code = body.otp;
        return true;
      },
      { message: 'Owned fictional SMTP received verification code', timeout: 15_000 },
    )
    .toBe(true);
  try {
    await page.getByLabel('Mã xác minh 6 chữ số').fill(code);
    const verified = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/v1/auth/verify-email',
    );
    await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
    expect((await verified).status(), 'Real verification status').toBe(200);
    await expect(page.getByRole('heading', { name: 'Email đã được xác minh' })).toBeVisible();
  } finally {
    const field = page.getByLabel('Mã xác minh 6 chữ số');
    if ((await field.count()) && (await field.isEnabled())) await field.fill('');
  }
  await page.getByRole('link', { name: 'Đăng nhập tài khoản', exact: true }).click();
  await expect(page.getByLabel('Địa chỉ email', { exact: true })).toHaveValue(email);
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue('');
  const signedIn = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/auth/login' &&
      response.request().method() === 'POST',
  );
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  expect((await signedIn).status(), 'Real login status after verified signup').toBe(200);
  // The safe return target survives register → verify → login; it does not grant clan access.
  await expect(page).toHaveURL(/\/tree$/);
  await expect(page.locator('.api-tree-person')).toHaveCount(0);
});
