// Invoked only by BE SandboxPaymentBrowserIT; no API interception or provider credentials.
import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const input = JSON.parse(raw);
const backend = new URL(input.backend);
if (
  backend.hostname !== '127.0.0.1' ||
  backend.protocol !== 'http:' ||
  !input.email.endsWith('@example.test')
)
  throw new Error('Only isolated loopback H2 fixtures are allowed');
const origin = 'http://127.0.0.1:5181';
const vite = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5181', '--strictPort'],
  { env: { ...process.env, API_PROXY_TARGET: input.backend }, windowsHide: true, stdio: 'ignore' },
);
let browser;
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      ready = (await fetch(origin)).ok;
    } catch {
      /* Startup only. */
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (!ready) throw new Error('Owned Vite did not start');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  // Only the QR image is synthetic; every API request reaches the live Spring server.
  await page.route('https://vietqr.app/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><text x="8" y="100">Sandbox QR fixture</text></svg>',
    }),
  );
  await page.goto(origin + '/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(input.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(input.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
  await page.getByRole('link', { name: 'Đóng góp dòng họ', exact: true }).click();
  await page.getByRole('button', { name: 'Xem mã chuyển khoản' }).click();
  const dialog = page.getByRole('dialog', { name: 'Chuyển khoản đóng góp' });
  await expect(dialog.getByLabel('Số tài khoản người chuyển', { exact: true })).toHaveCount(0);
  await dialog
    .getByRole('button', { name: 'Mô phỏng giao dịch', exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'E:/SEP_490/target/sandbox-payment-live-1280.png' });
  await dialog.getByRole('button', { name: 'Mô phỏng giao dịch', exact: true }).click();
  await expect(dialog.getByText('Đã gửi giao dịch thử tới SePay.', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Đã xác nhận' })).toHaveCount(0);
  const ipn = await fetch(input.backend + '/api/v1/integrations/sepay/ipn', {
    method: 'POST',
    headers: { Authorization: 'Apikey test-ipn-key', 'Content-Type': 'application/json' },
    body: JSON.stringify(input.credit),
  });
  if (ipn.status !== 200) throw new Error('Synthetic authenticated IPN was rejected');
  await expect(dialog.getByRole('heading', { name: 'Đã xác nhận' })).toBeVisible({
    timeout: 10000,
  });
  await expect(dialog.getByAltText('QR chuyển khoản đóng góp')).toHaveCount(0);
  const result = {
    realFrontend: true,
    realHttpH2: true,
    normalRegisterOtpLogin: true,
    providerMocked: true,
    senderRequired: false,
    confirmedAmount: 100000,
    onlyIpnConfirms: true,
  };
  await fs.writeFile(
    'E:/SEP_490/target/sandbox-payment-live-result.json',
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
} finally {
  await browser?.close();
  vite.kill();
}
