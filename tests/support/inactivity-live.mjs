// Invoked by InactivitySuccessionHttpTest with synthetic accounts on isolated loopback H2.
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
  !input.ownerEmail.endsWith('@example.test') ||
  !input.candidateEmail.endsWith('@example.test')
) {
  throw new Error('Only isolated loopback fixtures are allowed');
}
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
    if (vite.exitCode !== null) throw new Error('Owned Vite exited during startup');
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
  const errors = [];
  async function login(email) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin + '/login');
    await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(input.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
    return page;
  }
  const owner = await login(input.ownerEmail);
  await owner.goto(origin + '/succession');
  const ownerPanel = owner.locator('.inactivity-succession-panel');
  await expect(ownerPanel).toContainText('Chưa bật');
  await ownerPanel.getByLabel('Sau bao nhiêu ngày tôi không hoạt động thì cảnh báo?').fill('45');
  await ownerPanel
    .getByLabel('Sau cảnh báo, chờ thêm bao nhiêu ngày trước khi chuyển quyền?')
    .fill('5');
  await ownerPanel.getByLabel('Nhập email thành viên để tra cứu').fill(input.candidateEmail);
  await ownerPanel.getByRole('button', { name: 'Tìm email', exact: true }).click();
  await expect(ownerPanel.getByLabel('Người nhận quyền kế nhiệm')).toHaveValue(/^[1-9]\d*$/);
  await ownerPanel.getByRole('checkbox').check();
  await ownerPanel.getByRole('button', { name: 'Gửi đề nghị kế nhiệm' }).click();
  await expect(ownerPanel).toContainText('Chờ người kế nhiệm đồng ý');
  await owner.reload();
  await expect(ownerPanel).toContainText('Không hoạt động 45 ngày');
  await ownerPanel.scrollIntoViewIfNeeded();
  await owner.screenshot({
    path: path.join(input.artifacts, 'owner-configured-1280.png'),
    fullPage: true,
  });
  expect(
    await owner.evaluate(() => globalThis.document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1280);
  const candidate = await login(input.candidateEmail);
  await candidate.goto(origin + '/notifications');
  await candidate.getByRole('button', { name: 'Xem chi tiết', exact: true }).first().click();
  const candidatePanel = candidate.locator('.inactivity-succession-panel');
  await expect(candidatePanel).toContainText('Không hoạt động 45 ngày');
  await expect(candidate.getByRole('button', { name: 'Đồng ý chỉ định', exact: true })).toHaveCount(
    0,
  );
  await candidatePanel
    .getByRole('button', { name: 'Đồng ý nhận quyền tự động', exact: true })
    .click();
  await expect(candidatePanel).toContainText('Đang theo dõi hoạt động');
  await owner.reload();
  await expect(ownerPanel).toContainText('Đang theo dõi hoạt động');
  await ownerPanel.getByRole('button', { name: 'Tôi vẫn đang quản lý' }).click();
  await expect(ownerPanel).toContainText('Đã xác nhận bạn đang quản lý');
  // Reopen so the optimistic version reflects the owner's check-in.
  await candidate.reload();
  await candidate.getByRole('button', { name: 'Xem chi tiết', exact: true }).first().click();
  await candidatePanel
    .getByRole('button', { name: 'Rút đồng ý nhận quyền tự động', exact: true })
    .click();
  await expect(candidatePanel).toContainText('Đã dừng chuyển giao tự động');
  await owner.reload();
  await expect(ownerPanel).toContainText('Đã tắt');
  expect(errors).toEqual([]);
  await fs.writeFile(
    path.join(input.artifacts, 'result.json'),
    JSON.stringify(
      {
        realFrontend: true,
        realHttpH2: true,
        normalLogin: true,
        configured: true,
        persistedAfterReload: true,
        accepted: true,
        checkedIn: true,
        withdrawn: true,
        viewport: '1280x720',
      },
      null,
      2,
    ),
  );
  console.log('Inactivity succession live H2 browser: PASS');
} finally {
  await browser?.close();
  vite.kill();
}
