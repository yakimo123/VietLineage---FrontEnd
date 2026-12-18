import { createServer } from 'vite';
import { chromium, expect } from '@playwright/test';
import path from 'node:path';
let input = '';
for await (const part of process.stdin) input += part;
const cfg = JSON.parse(input);
if (new URL(cfg.backend).hostname !== '127.0.0.1')
  throw new Error('Live test requires an owned loopback H2 backend.');
process.env.API_PROXY_TARGET = cfg.backend;
const server = await createServer({ server: { host: '127.0.0.1', port: 5228, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const role of ['owner', 'head']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:5228/login');
    await page.getByLabel(/Email/i).fill(cfg[role]);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(cfg.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.waitForURL((url) => !url.pathname.includes('login'));
    await page.goto('http://127.0.0.1:5228/events/new');
    await page.getByLabel('Tên sự kiện *', { exact: true }).fill(`Kiem thu chi ${role}`);
    await page
      .getByRole('combobox', { name: 'Loại sự kiện *', exact: true })
      .selectOption('CLAN_MEETING');
    const scope = page.getByRole('combobox', { name: 'Phạm vi sự kiện', exact: true });
    if (role === 'owner') {
      await expect(scope).toHaveValue('');
      await scope.selectOption(String(cfg.branchId));
      await page.getByRole('button', { name: 'Giao trưởng chi phụ trách', exact: true }).click();
    } else {
      await expect(scope).toHaveValue(String(cfg.branchId));
      await expect(scope).toBeDisabled();
      await expect(scope.locator('option')).toHaveCount(1);
    }
    await page.screenshot({ path: path.join(cfg.artifacts, `${role}-create.png`) });
    const response = page.waitForResponse(
      (r) => r.request().method() === 'POST' && /\/events$/.test(new URL(r.url()).pathname),
    );
    await page.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
    const saved = await response;
    expect(saved.status()).toBe(201);
    const event = (await saved.json()).data;
    expect(event.branchId).toBe(cfg.branchId);
    await page.waitForURL(new RegExp(`/events/${event.id}`));
    await page.reload();
    await expect(page.getByText('Chi thu nghiem', { exact: true }).first()).toBeVisible();
    await page.goto(`http://127.0.0.1:5228/events/${event.id}/edit`);
    await expect(
      page.getByRole('combobox', { name: 'Phạm vi sự kiện', exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole('combobox', { name: 'Phạm vi sự kiện', exact: true })).toHaveValue(
      String(cfg.branchId),
    );
    await page.screenshot({ path: path.join(cfg.artifacts, `${role}-edit.png`), fullPage: true });
    await context.close();
    console.log(`${role}: create, reload, immutable scope PASS`);
  }
} finally {
  await browser.close();
  await server.close();
}
