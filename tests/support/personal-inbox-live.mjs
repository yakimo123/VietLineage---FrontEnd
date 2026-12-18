// Only invoked by BE PersonalInboxBrowserIT against its isolated, loopback H2 database.
import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const input = JSON.parse(raw);
const backend = new URL(input.backend);
if (
  backend.hostname !== '127.0.0.1' ||
  backend.protocol !== 'http:' ||
  !input.email.endsWith('@example.test')
)
  throw new Error('Only isolated loopback test fixtures are allowed');
const origin = 'http://127.0.0.1:5184';
const vite = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5184', '--strictPort'],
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  const responses = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.request().method() === 'POST' && response.url().endsWith('/designation/accept'))
      responses.push(response.status());
  });
  await page.goto(origin + '/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(input.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(input.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
  await page
    .locator('aside.desktop-sidebar')
    .getByRole('link', { name: 'Thông báo', exact: true })
    .click();
  await expect(page.getByText('Cập nhật chỉ định người kế nhiệm', { exact: true })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.locator('main a[href^="/succession"]')).toHaveCount(0);
  await page.screenshot({ path: path.join(input.artifacts, 'inbox-1280.png') });
  await page.getByRole('button', { name: 'Xem chi tiết', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Chỉ định người kế nhiệm' });
  await expect(dialog.getByText('Bạn được chỉ định là người kế nhiệm chính.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Đồng ý chỉ định', exact: true }).click();
  await expect(dialog.getByText('Bạn đã đồng ý với chỉ định hiện tại.')).toBeVisible();
  await page.screenshot({ path: path.join(input.artifacts, 'designation-accepted-1280.png') });
  await dialog.getByRole('button', { name: 'Rút lại đồng ý', exact: true }).click();
  await expect(dialog.getByText('Đã ghi nhận không đồng ý chỉ định.')).toBeVisible();
  await expect(dialog.getByText('Bạn chưa đồng ý với chỉ định hiện tại.')).toBeVisible();
  expect(responses).toEqual([200, 200]);
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.evaluate(() => {
    globalThis.window.history.pushState({}, '', '/succession');
    globalThis.window.dispatchEvent(new globalThis.PopStateEvent('popstate'));
  });
  await expect(page.getByText('Trang dành cho chủ dòng họ', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  await fs.writeFile(
    path.join(input.artifacts, 'result.json'),
    JSON.stringify(
      {
        realFrontend: true,
        realHttpH2: true,
        normalLogin: true,
        acceptedAndWithdrawn: true,
        ownerPageBlocked: true,
        responses,
      },
      null,
      2,
    ),
  );
  console.log('Personal inbox live H2 browser: PASS');
} finally {
  await browser?.close();
  vite.kill();
}
