import { createServer } from 'vite';
import { chromium, expect } from '@playwright/test';
import path from 'node:path';
let input = '';
for await (const part of process.stdin) input += part;
const cfg = JSON.parse(input);
if (new URL(cfg.backend).hostname !== '127.0.0.1') throw Error('Owned loopback required');
process.env.API_PROXY_TARGET = cfg.backend;
const server = await createServer({ server: { host: '127.0.0.1', port: 5228, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('http://127.0.0.1:5228/login');
  await page.getByLabel(/Email/i).fill(cfg.head);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(cfg.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.includes('login'));
  await page.goto(
    `http://127.0.0.1:5228/tree?treeId=${cfg.treeId}&view=branches&scopeBranch=${cfg.branchId}`,
  );
  await page.getByRole('button', { name: 'Thao tác với Goc chi thu nghiem', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sửa hồ sơ trong chi', exact: true }).click();
  await page.getByLabel('Họ tên trên hồ sơ').fill('Goc chi da sua');
  const patch = page.waitForResponse(
    (r) => r.request().method() === 'PATCH' && r.url().includes('/members/'),
  );
  await page.getByRole('button', { name: 'Lưu trên cây' }).click();
  expect((await patch).status()).toBe(200);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Thao tác với Goc chi da sua', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Thêm con', exact: true }).click();
  await page
    .getByRole('combobox')
    .filter({ has: page.locator('option[value="FATHER"]') })
    .selectOption('FATHER');
  await page.getByRole('combobox', { name: 'Là con', exact: true }).selectOption('ADOPTIVE');
  await page.getByRole('combobox', { name: 'Mẹ', exact: true }).selectOption('none');
  await page.getByLabel('Họ và tên *', { exact: true }).fill('Con nuoi thu nghiem');
  await page.getByRole('button', { name: /Thông tin thêm/ }).click();
  await page.getByRole('textbox', { name: /Nguồn thông tin quan hệ/ }).fill('Du lieu thu nghiem');
  await page.screenshot({ path: path.join(cfg.artifacts, 'add-child-1280.png') });
  const post = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/members'),
  );
  await page.getByRole('button', { name: 'Thêm vào gia phả', exact: true }).click();
  expect((await post).status()).toBe(201);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Thao tác với Con nuoi thu nghiem', exact: true }),
  ).toBeVisible();
  console.log('PASS head rename, create child, reload through real H2 HTTP');
} finally {
  await browser.close();
  await server.close();
}
