const { readFileSync } = require('node:fs');
const { chromium } = require('@playwright/test');

const api = 'http://127.0.0.1:8080/api/v1';
const user = JSON.parse(
  readFileSync('C:\\Users\\Admin\\AppData\\Local\\Temp\\opencode\\test-user.json', 'utf8'),
);

async function call(path, method, body, token, expected = method === 'POST' ? 201 : 200) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status !== expected) {
    throw new Error(`${method} ${path} -> ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  const json = await response.json();
  return json.data;
}

(async () => {
  const login = await call('/auth/login', 'POST', user, undefined, 200);
  const token = login.accessToken;
  const suffix = Date.now().toString(36);
  const clan = await call('/clans', 'POST', {
    name: `OpenCode Evidence ${suffix}`,
    code: `OC-EV-${suffix}`,
    description: 'Fictional UI check data.',
  }, token);
  const tree = await call('/family-trees', 'POST', {
    clanId: clan.id,
    name: `OpenCode Evidence Tree ${suffix}`,
  }, token);
  const member = await call('/family-members', 'POST', {
    familyTreeId: tree.id,
    fullName: `Người kiểm thử đính kèm ${suffix}`,
    gender: 'UNKNOWN',
    lifeStatus: 'ALIVE',
    visibility: 'MEMBERS_ONLY',
    names: [],
  }, token);
  const source = await call(`/family-trees/${tree.id}/evidence`, 'POST', {
    memberId: member.id,
    title: `Nguồn kiểm thử đính kèm ${suffix}`,
    description: 'Kiểm tra tệp đính kèm.',
    sourceType: 'GIA_PHA',
    sourceUrl: '',
    visibility: 'MEMBERS_ONLY',
    relationshipIds: [],
  }, token);
  console.log(JSON.stringify({ stage: 'setup', clanId: clan.id, treeId: tree.id, memberId: member.id, sourceId: source.id }));

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const events = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname.endsWith('r2.cloudflarestorage.com') || url.pathname.includes('/evidence/')) {
      events.push({ type: 'request', method: request.method(), path: url.pathname, host: url.hostname });
    }
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.hostname.endsWith('r2.cloudflarestorage.com') || url.pathname.includes('/evidence/')) {
      events.push({ type: 'response', status: response.status(), method: response.request().method(), path: url.pathname, host: url.hostname });
    }
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    if (url.hostname.endsWith('r2.cloudflarestorage.com') || url.pathname.includes('/evidence/')) {
      events.push({ type: 'failed', method: request.method(), path: url.pathname, host: url.hostname, error: request.failure()?.errorText });
    }
  });
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
  });

  try {
    await page.goto('http://127.0.0.1:5173/login', { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Địa chỉ email', { exact: true }).fill(user.email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(user.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.waitForURL(/\/dashboard$/, { timeout: 20_000 });
    const choice = page.locator('dialog[open], .clan-scope').getByRole('button', { name: new RegExp('OpenCode Evidence') }).first();
    const chosen = page.locator('aside.desktop-sidebar').getByRole('button', { name: new RegExp('OpenCode Evidence') });
    await choice.or(chosen).first().waitFor({ state: 'visible', timeout: 20_000 });
    if (await choice.isVisible()) await choice.click();
    await page.waitForTimeout(500);

    await page.goto(`http://127.0.0.1:5173/family-records?member=${member.id}&tab=sources`);
    await page.getByText(source.title, { exact: true }).waitFor({ state: 'visible', timeout: 20_000 });
    await page.getByRole('button', { name: 'Đính kèm tệp' }).first().click();
    const pdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n'),
      Buffer.alloc(37566 - 9, 0x20),
    ]);
    await page.locator('input[type=file]').setInputFiles({
      name: 'check.pdf',
      mimeType: 'application/pdf',
      buffer: pdf,
    });
    await page.waitForTimeout(8000);

    const card = page.locator('article.api-source-card').filter({ hasText: source.title });
    const visible = await card.innerText();
    const alert = await page.locator('.fr-error, [role=alert]').allInnerTexts();
    console.log(JSON.stringify({
      stage: 'ui',
      card: visible.slice(0, 1200),
      alerts: alert.map((text) => text.slice(0, 500)),
      events,
      consoleErrors,
    }, null, 2));
  } catch (error) {
    console.log(JSON.stringify({ stage: 'failure', error: String(error).slice(0, 1000), events, consoleErrors }, null, 2));
  } finally {
    await browser.close();
    console.log(JSON.stringify({ stage: 'cleanup-ids', clanId: clan.id, treeId: tree.id, memberId: member.id, sourceId: source.id }));
  }
})();
