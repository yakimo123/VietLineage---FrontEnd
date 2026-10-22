/**
 * PUBLIC FICTIONAL LOCAL TEST DATA ONLY. Re-records tests/fixtures/api-stitch/{owner,member}.json,
 * the replayed reads behind tests/e2e/api-stitch-screens.spec.ts.
 *
 * Needs the separately owned loopback H2 backend (127.0.0.1:18081) seeded with
 * seed-backend-preview.mjs then seed-backend-demo.mjs, and the API dev server
 * (`npm run dev:h2 -- --port 5210 --strictPort`). The demo campaign is opened first (a local write on the
 * fictional clan) so the member view has an open campaign. Only GET answers are written;
 * sign-in answers are skipped, so no token can reach a fixture.
 *
 *   $env:VIETLINEAGE_LOCAL_PREVIEW_SEED='true'; node tests/support/record-stitch-fixtures.mjs
 * Optional: PLAYWRIGHT_CHROMIUM_PATH=<chromium executable> when Chrome is not installed.
 */
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const api = 'http://127.0.0.1:18081/api/v1';
const ui = 'http://127.0.0.1:5210';
const password = 'TestVietLineage2026!';
const accounts = {
  owner: 'fe-preview-owner@example.test',
  member: 'fe-preview-member@example.test',
};
const clanName = 'Dòng họ Lê Đình';
if (process.env.VIETLINEAGE_LOCAL_PREVIEW_SEED !== 'true')
  throw new Error('Explicit opt-in and the owned loopback H2/test UI ports are required.');

async function call(path, token, method = 'GET', body) {
  const response = await fetch(`${api}${path}`, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`Local fixture ${method} ${path} failed (${response.status}).`);
  return (await response.json()).data;
}

/** Give the seeded draft campaign its period and event, then open it (local H2 only). */
async function openDemoCampaign() {
  const { accessToken } = await call('/auth/login', null, 'POST', {
    email: accounts.owner,
    password,
  });
  const clans = await call('/clans?page=0&size=50', accessToken);
  const clan = clans.content.find((item) => item.code === 'HO-LE-DINH');
  if (!clan) throw new Error('Seed the demo clan HO-LE-DINH first.');
  const campaigns = await call(`/clans/${clan.id}/donation-campaigns?page=0&size=20`, accessToken);
  let campaign = campaigns.content.find((item) => item.status === 'DRAFT');
  if (!campaign) return;
  const events = await call(
    `/clans/${clan.id}/events?page=0&size=50&status=PUBLISHED`,
    accessToken,
  );
  const event = events.content.find((item) => /khuyến học/i.test(item.name)) ?? events.content[0];
  // The backend wall clock is Asia/Ho_Chi_Minh (UTC+7); seconds stay at :00.
  const vietnam = (offset) =>
    new Date(Date.now() + 7 * 3600e3 + offset).toISOString().slice(0, 17) + '00';
  campaign = await call(
    `/clans/${clan.id}/donation-campaigns/${campaign.id}`,
    accessToken,
    'PATCH',
    {
      expectedVersion: campaign.version,
      eventId: event.id,
      opensAt: vietnam(-3600e3),
      closesAt: vietnam(60 * 86400e3),
    },
  );
  await call(`/clans/${clan.id}/donation-campaigns/${campaign.id}/open`, accessToken, 'POST', {
    expectedVersion: campaign.version,
  });
}

const shared = [
  '/dashboard',
  '/tree',
  '/members',
  '/members/9',
  '/relationships',
  '/family-records?member=9',
  '/family-records?member=9&tab=timeline',
  '/family-records?member=9&tab=sources',
  '/family-records?member=9&tab=changes',
  '/family-records?member=9&tab=privacy',
  '/events',
  '/events/1',
  '/heritage',
  '/heritage/restore',
  '/notifications',
  '/requests',
  '/requests?tab=proposals',
  '/donations',
  '/subscription',
  '/administration',
  '/administration/permissions',
  '/administration/approvals',
  '/administration/activity',
  '/administration/public-page',
  '/website',
  '/settings/privacy',
  '/account',
  '/join',
];
const ownerOnly = [
  '/members/9/edit',
  '/members/new',
  '/family-records?member=9&tab=duplicates',
  '/events/1/edit',
  '/events/new',
  '/requests?tab=queue',
];

async function record(browser, role) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const startedAt = new Date().toISOString();
  const reads = {};
  const pending = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    if (!url.pathname.startsWith('/api/v1/') || path.startsWith('/auth/')) return;
    if (response.request().method() !== 'GET') return;
    pending.push(
      response
        .json()
        .then((body) => {
          reads[`${path}${url.search}`] = { status: response.status(), body };
        })
        .catch(() => {}),
    );
  });
  // In-app navigation keeps the in-memory session (a reload signs out by design).
  const go = async (target) => {
    // Runs in the page; globalThis is the browser window there.
    await page.evaluate((path) => {
      globalThis.history.pushState({}, '', path);
      globalThis.dispatchEvent(new globalThis.PopStateEvent('popstate'));
    }, target);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1300);
  };
  await page.goto(`${ui}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(accounts[role]);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.waitForURL(/\/dashboard$/);
  const name = new RegExp(clanName);
  const choice = page.locator('dialog[open], .clan-scope').getByRole('button', { name }).first();
  const chosen = page.locator('aside.desktop-sidebar').getByRole('button', { name });
  await choice.or(chosen).first().waitFor({ timeout: 15_000 });
  if (await choice.isVisible()) await choice.click();
  await chosen.waitFor();
  for (const path of [...shared, ...(role === 'owner' ? ownerOnly : [])]) await go(path);
  // Reads that only dialogs make: the pledge form, the campaign editor, every report target.
  await go('/donations');
  const pledge = page.getByRole('button', { name: 'Chung tay với đợt này' });
  if (await pledge.isVisible().catch(() => false)) {
    await pledge.click();
    await page.waitForTimeout(1000);
    await page.keyboard.press('Escape');
  }
  if (role === 'owner') {
    await page.getByRole('button', { name: 'Tạo đợt đóng góp' }).first().click();
    await page.waitForTimeout(1500);
    await page.keyboard.press('Escape');
  }
  await go('/requests');
  await page.getByRole('button', { name: 'Gửi phản ánh' }).first().click();
  for (const kind of ['Quan hệ gia phả', 'Trang dòng họ', 'Bài viết', 'Hồ sơ gia phả']) {
    await page.locator('dialog[open]').getByText(kind, { exact: true }).click();
    await page.waitForTimeout(1000);
  }
  await Promise.all(pending);
  const me = reads['/users/me']?.body?.data;
  if (!me) throw new Error('The account screen did not load /users/me.');
  const fixture = {
    meta: {
      recordedAt: startedAt,
      clan: clanName,
      user: {
        id: me.id,
        fullName: me.fullName,
        email: me.email,
        status: me.status,
        emailVerified: me.emailVerified,
        phoneVerified: me.phoneVerified,
      },
    },
    reads: Object.fromEntries(Object.entries(reads).sort(([a], [b]) => a.localeCompare(b))),
  };
  const text = JSON.stringify(fixture, null, 1);
  if (
    /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/.test(text) ||
    /"(accessToken|refreshToken|password|otp|secret)"\s*:/i.test(text) ||
    /X-Amz-(Signature|Credential)|[?&]signature=/i.test(text)
  )
    throw new Error(`Refusing to write ${role}.json: it contains a credential-like value.`);
  fs.writeFileSync(new URL(`../fixtures/api-stitch/${role}.json`, import.meta.url), `${text}\n`);
  console.log(`${role}.json: ${Object.keys(reads).length} reads`);
  await page.close();
}

await openDemoCampaign();
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
    : { channel: 'chrome' },
);
try {
  await record(browser, 'owner');
  await record(browser, 'member');
} finally {
  await browser.close();
}
