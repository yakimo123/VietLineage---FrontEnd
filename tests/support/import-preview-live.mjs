// Only invoked by BE ImportPreviewBrowserIT against its isolated, loopback H2 database.
import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const input = JSON.parse(raw);
const backend = new URL(input.backend);
if (
  backend.hostname !== '127.0.0.1' ||
  backend.protocol !== 'http:' ||
  !input.sender.endsWith('@example.test') ||
  !input.receiver.endsWith('@example.test')
)
  throw new Error('Only isolated loopback test fixtures are allowed');
const origin = 'http://127.0.0.1:5186';
const vite = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5186', '--strictPort'],
  {
    env: {
      ...process.env,
      API_PROXY_TARGET: input.backend,
      VITE_DATA_MODE: 'api',
      VITE_API_BASE_URL: '/api/v1',
    },
    windowsHide: true,
    stdio: 'ignore',
  },
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      ready = (await fetch(origin)).ok;
    } catch {
      /* Startup only. */
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Owned Vite did not start');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const pages = [];
  for (const email of [input.receiver, input.sender]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.goto(origin + '/login');
    await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(input.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
    await page.goto(origin + '/genealogy-imports');
    await page.getByRole('button', { name: new RegExp('#' + input.id + ' · ') }).click();
    pages.push(page);
  }
  const [receiver, sender] = pages;
  await receiver.getByRole('button', { name: 'Tiếp nhận đề nghị' }).click();
  await receiver.getByLabel(/Tôi đồng ý chia sẻ/).check();
  await receiver.getByRole('button', { name: 'Mở cây dự kiến', exact: true }).click();
  const tree = receiver.getByRole('img', { name: 'Sơ đồ cây gia phả sau khi nhập' });
  await expect(tree).toBeVisible({ timeout: 20000 });
  await expect(receiver.locator('.import-person-reused')).toHaveCount(1);
  await expect(receiver.getByRole('button', { name: 'Xác nhận phía nhận' })).toBeDisabled();
  await tree.scrollIntoViewIfNeeded();
  await receiver.screenshot({ path: path.join(input.artifacts, 'preview-1280.png') });
  await receiver.getByRole('button', { name: 'Kiểm tra Nguyễn Văn An', exact: true }).click();
  await receiver.getByRole('button', { name: 'Đúng, cùng một người với Nguyễn Văn An' }).click();
  await expect(receiver.getByText('0 hồ sơ cần kiểm tra.', { exact: false })).toBeVisible({
    timeout: 20000,
  });
  await sender.getByRole('button', { name: 'Làm mới đề nghị' }).click();
  await expect(sender.getByRole('img', { name: 'Sơ đồ cây gia phả sau khi nhập' })).toBeVisible({
    timeout: 20000,
  });
  await sender
    .getByLabel('Nhập tên cây nguồn để xác nhận chuyển:', { exact: false })
    .fill(input.sourceTree);
  await sender.getByLabel('Tôi đã đối chiếu bản xem trước này').check();
  await receiver.getByLabel('Tôi đã đối chiếu bản xem trước này').check();
  const confirmSender = () => sender.getByRole('button', { name: 'Xác nhận phía gửi' }).click();
  const confirmReceiver = () =>
    receiver.getByRole('button', { name: 'Xác nhận phía nhận' }).click();
  await (input.sourceFirst ? confirmSender() : confirmReceiver());
  // Reopen the request after the first confirmation and regenerate the same preview.
  const first = input.sourceFirst ? sender : receiver;
  await expect(
    first.getByText(input.sourceFirst ? /Bên gửi: Đã xác nhận/ : /Bên nhận: Đã xác nhận/),
  ).toBeVisible({ timeout: 20000 });
  await first.reload();
  await first.getByRole('button', { name: new RegExp('#' + input.id + ' · ') }).click();
  await expect(first.getByRole('img', { name: 'Sơ đồ cây gia phả sau khi nhập' })).toBeVisible({
    timeout: 20000,
  });
  await first.getByRole('button', { name: 'Tạo bản xem trước' }).click();
  await expect(
    first.getByText(input.sourceFirst ? /Bên gửi: Đã xác nhận/ : /Bên nhận: Đã xác nhận/),
  ).toBeVisible();
  await (input.sourceFirst ? confirmReceiver() : confirmSender());
  await receiver.getByRole('button', { name: 'Làm mới đề nghị' }).click();
  await expect(receiver.getByText('Bên gửi: Đã xác nhận · Bên nhận: Đã xác nhận')).toBeVisible({
    timeout: 20000,
  });
  await receiver.reload();
  await receiver.getByRole('button', { name: new RegExp('#' + input.id + ' · ') }).click();
  await expect(receiver.getByRole('button', { name: 'Thực hiện nhập', exact: true })).toBeVisible({
    timeout: 20000,
  });
  await receiver
    .getByLabel('Tôi đồng ý nhập vào cây nhận và lưu trữ phần nguồn đã nhập.', { exact: false })
    .check();
  await receiver.getByRole('button', { name: 'Thực hiện nhập', exact: true }).click();
  await expect(receiver.getByRole('link', { name: 'Mở chi sau nhập' })).toBeVisible({
    timeout: 20000,
  });
  console.log(
    'PASS: real HTTP/H2, two normal logins, matching preview, two-owner confirmation and import',
  );
} finally {
  await browser?.close();
  vite.kill();
}
