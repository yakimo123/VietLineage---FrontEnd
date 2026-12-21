import { emptyPresentation } from './tree-presentation';
import { readFileSync } from 'node:fs';
import { expect, type Page, type Route } from '@playwright/test';

/**
 * Replays reads recorded from a local H2 backend seeded with fictional people
 * (tests/support/record-stitch-fixtures.mjs), so API-mode screen contracts need no running
 * backend and no credentials. Writes are never replayed: each test answers its own.
 */
export type Reply = { status: number; body: unknown };
export type Account = {
  id: number;
  fullName: string;
  email: string;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
};
export type Recording = {
  meta: { recordedAt: string; clan: string; user: Account };
  reads: Record<string, Reply>;
};
export const recording = (role: 'owner' | 'member'): Recording =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/api-stitch/${role}.json`, import.meta.url), 'utf8'),
  ) as Recording;

export const accessToken = 'stitch-contract-access';
export const envelope = (status: number, data: unknown, errorCode?: string) => ({
  status,
  message: status < 400 ? 'Success' : 'Contract fixture',
  ...(errorCode ? { errorCode } : {}),
  data,
});
export const paged = (content: unknown[], size = 20) => ({
  content,
  pageNumber: 0,
  pageSize: size,
  totalElements: content.length,
  totalPages: content.length ? 1 : 0,
  last: true,
});

/** Implementation words, raw error codes and empty values a family member should never read. */
export const technicalWords =
  /\b(?:backend|frontend|endpoint|token|json|http|undefined|null|NaN)\b|máy chủ|phiên bản|\[object Object\]/i;
export const technicalCodes = /\b(?:BE|FE|API)\b|\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/;

export type Call = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
};
export type Handler = (route: Route, call: Call) => Promise<void>;

/**
 * Event windows carry "now" to the second (from=2026-10-21T15:54:44). The clock is pinned to
 * the recording start, so only the time of day differs; dates and fixed bounds still decide.
 */
export const readKey = (key: string) =>
  key.replace(/(\d{4}-\d{2}-\d{2})T(?!00%3A00%3A00)\d{2}%3A\d{2}%3A\d{2}/g, '$1T~');

export type Traffic = {
  misses: string[];
  unauthorized: string[];
  writes: Call[];
  calls: Call[];
};

/** The name check before adding a person (BE 3fd1b9b) is a POST that saves nothing. */
const nameCheck = /^\/family-trees\/(\d+)\/members\/duplicate-check$/;

/**
 * Serve recorded reads. A handler keyed `METHOD /path?query` or `METHOD /path` answers first
 * (reads included, to change one answer); a write without a handler is refused with 409.
 * Guest reads (`/public/…`) must go without the sign-in header; unless a test answers them, they
 * meet the recorded server's default: sharing outside the clan switched off (503).
 */
export async function serve(
  page: Page,
  rec: Recording,
  handlers: Record<string, Handler> = {},
  /** Extra fields in the login answer, e.g. a forged role that must grant nothing. */
  loginExtras: Record<string, unknown> = {},
): Promise<Traffic> {
  const traffic: Traffic = { misses: [], unauthorized: [], writes: [], calls: [] };
  const reads = new Map(Object.entries(rec.reads).map(([key, reply]) => [readKey(key), reply]));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = request.method();
    if (method === 'POST' && path === '/auth/login')
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          accessToken,
          refreshToken: 'stitch-contract-refresh',
          tokenType: 'Bearer',
          expiresIn: 3600,
          user: { ...rec.meta.user, ...loginExtras },
        }),
      });
    if (path === '/auth/logout') return route.fulfill({ status: 200, json: envelope(200, null) });
    const guest = path.startsWith('/public/');
    const authorization = request.headers().authorization;
    if (guest ? authorization !== undefined : authorization !== `Bearer ${accessToken}`)
      traffic.unauthorized.push(`${method} ${path}`);
    const call: Call = {
      method,
      path,
      query: url.searchParams,
      headers: request.headers(),
      body: request.postData() ? (request.postDataJSON() as unknown) : null,
    };
    traffic.calls.push(call);
    // Activity pulses remain in calls, separately from business mutations.
    if (method !== 'GET' && !nameCheck.test(path) && path !== '/users/me/activity')
      traffic.writes.push(call);
    const handler = handlers[`${method} ${path}${url.search}`] ?? handlers[`${method} ${path}`];
    if (handler) return handler(route, call);
    const presentation = /^\/family-trees\/(\d+)\/presentation$/.exec(path);
    if (method === 'GET' && presentation)
      return route.fulfill({
        json: envelope(
          200,
          emptyPresentation(Number(presentation[1]), url.searchParams.get('view')),
        ),
      });
    if (method === 'POST' && path === '/users/me/activity') return route.fulfill({ status: 204 });
    const inactivity = /^\/clans\/(\d+)\/inactivity-succession$/.exec(path);
    if (method === 'GET' && inactivity)
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          clanId: Number(inactivity[1]),
          canManage: true,
          version: 0,
          ownerId: null,
          candidateId: null,
          inactiveDays: null,
          graceDays: null,
          status: 'NONE',
          lastActivityAt: null,
          warningAt: null,
          transferAfter: null,
          acceptedAt: null,
        }),
      });
    // Historic fixtures predate the unified inbox; feature tests supply their own recipient data.
    if (method === 'GET' && path === '/notifications/inbox')
      return route.fulfill({ status: 200, json: envelope(200, { ...paged([]), unreadCount: 0 }) });
    // The older recordings predate clan heritage profiles.
    const heritage = /^\/clans\/(\d+)\/heritage-profile$/.exec(path);
    if (method === 'GET' && heritage && reads.has(`/clans/${heritage[1]}`))
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          clanId: Number(heritage[1]),
          version: 0,
          configured: false,
          ancestralTemples: [],
          ancestralTombs: [],
        }),
      });
    // Historic website recordings predate owner-selected content.
    if (method === 'GET' && /^\/clans\/\d+\/website\/(content\/)?selection$/.test(path))
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          configured: false,
          version: 0,
          treeIds: [],
          eventIds: [],
          albumIds: [],
        }),
      });
    if (
      method === 'GET' &&
      /^\/clans\/\d+\/media-albums$/.test(path) &&
      !reads.has(readKey(`${path}${url.search}`))
    )
      return route.fulfill({ status: 200, json: envelope(200, paged([])) });
    if (
      method === 'GET' &&
      /^\/clans\/\d+\/events$/.test(path) &&
      url.searchParams.get('size') === '100' &&
      !reads.has(readKey(`${path}${url.search}`))
    )
      return route.fulfill({ status: 200, json: envelope(200, paged([])) });
    // Older Event recordings have no coordinator assigned; this is a fixture-only API read.
    if (
      method === 'GET' &&
      /^\/clans\/\d+\/events\/responsible-candidates$/.test(path) &&
      !reads.has(readKey(`${path}${url.search}`))
    )
      return route.fulfill({ status: 200, json: envelope(200, paged([])) });
    // Older Event recordings predate event finance: like the server for an event without a plan,
    // the plan read by the information tab's timeline answers 404 ("no plan yet").
    if (
      method === 'GET' &&
      /^\/clans\/\d+\/events\/\d+\/finance\/plan$/.test(path) &&
      !reads.has(readKey(`${path}${url.search}`))
    )
      return route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
    // Older recordings predate the separate "Chưa rõ" count; their people have no unknown status.
    if (
      method === 'GET' &&
      /^\/family-trees\/\d+\/members\/search$/.test(path) &&
      url.searchParams.get('lifeStatus') === 'UNKNOWN' &&
      !reads.has(readKey(`${path}${url.search}`))
    )
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          content: [],
          pageNumber: 0,
          pageSize: Number(url.searchParams.get('size') ?? 1),
          totalElements: 0,
          totalPages: 0,
          last: true,
          scopedTotalElements: 0,
          completeness: 'SCOPE_COMPLETE',
          graphVersion: null,
          generationDistances: {},
        }),
      });
    // Historical donation recordings have no Sandbox simulator enabled.
    if (
      method === 'GET' &&
      /^\/donations\/\d+\/sandbox-payments$/.test(path) &&
      !reads.has(`GET ${path}`)
    )
      return route.fulfill({
        status: 200,
        json: envelope(200, { enabled: false, environment: 'SANDBOX', attempt: null }),
      });
    // Older H2 recordings predate approved tree navigation; its empty reads are the baseline.
    if (
      method === 'GET' &&
      (/^\/family-trees\/\d+\/navigation-links$/.test(path) ||
        /^\/clans\/\d+\/tree-navigation-links\/received$/.test(path))
    )
      return route.fulfill({ status: 200, json: envelope(200, []) });
    // These historical recordings predate Bank Hub; their accounts have no enabled provider.
    if (method === 'GET' && path === '/clans/3/bank-hub')
      return route.fulfill({
        status: 200,
        json: envelope(200, {
          enabled: false,
          environment: 'SANDBOX',
          version: 0,
          state: 'DISCONNECTED',
          authorizationRequired: true,
          pendingUntil: null,
        }),
      });
    // The recorded accounts are plain users: the console probe answers like the server does.
    if (method === 'GET' && path === '/admin/me')
      return route.fulfill({ status: 403, json: envelope(403, null, 'ACCESS_DENIED') });
    if (method === 'GET' && /^\/clans\/\d+\/committee-terms$/.test(path))
      return route.fulfill({ status: 200, json: envelope(200, []) });
    // The recordings predate the donation bell in the shell: nothing is unread unless a test
    // answers it.
    if (
      method === 'GET' &&
      path === '/donations/notifications/unread-count' &&
      !reads.has(readKey(path))
    )
      return route.fulfill({ status: 200, json: envelope(200, 0) });
    if (
      method === 'GET' &&
      (/^\/clans\/\d+\/succession\/notifications$/.test(path) ||
        /^\/family-trees\/\d+\/branches$/.test(path)) &&
      !reads.has(readKey(`${path}${url.search}`))
    )
      return route.fulfill({ status: 200, json: envelope(200, paged([])) });
    // Unless a test answers it, the name check finds nobody else with the same name.
    const checked = nameCheck.exec(path);
    if (method === 'POST' && checked)
      return route.fulfill({
        status: 200,
        json: envelope(200, { treeId: Number(checked[1]), total: 0, candidates: [] }),
      });
    // The recordings predate subscriptions (BE a87a395). The owner's quota beside the main
    // buttons answers like that server for a clan on the free tier, counting the recorded trees
    // and profiles; a test that checks the quota answers it itself.
    const quota = /^\/clans\/(\d+)\/subscription\/usage$/.exec(path);
    if (method === 'GET' && quota)
      return route.fulfill({
        status: 200,
        json: envelope(200, freeUsage(reads, Number(quota[1]))),
      });
    if (guest && method === 'GET')
      return route.fulfill({
        status: 503,
        json: envelope(503, null, 'WEBSITE_SHARING_UNAVAILABLE'),
      });
    if (method !== 'GET')
      return route.fulfill({
        status: 409,
        json: envelope(409, null, 'CONTRACT_WRITE_NOT_EXPECTED'),
      });
    // Older recordings predate the owner's archived view of the tree; nobody in them is
    // archived, so the recorded tree is what the server answers for it.
    if (
      /^\/family-trees\/\d+\/graph$/.test(path) &&
      url.searchParams.get('includeArchived') === 'true' &&
      !reads.has(readKey(`${path}${url.search}`))
    ) {
      const plain = new URLSearchParams(url.searchParams);
      plain.delete('includeArchived');
      const recorded = reads.get(readKey(`${path}?${plain}`));
      if (recorded) return route.fulfill({ status: recorded.status, json: recorded.body });
    }
    const reply = reads.get(readKey(`${path}${url.search}`));
    if (!reply) {
      traffic.misses.push(`${path}${url.search}`);
      return route.fulfill({ status: 404, json: envelope(404, null, 'RESOURCE_NOT_FOUND') });
    }
    return route.fulfill({ status: reply.status, json: reply.body });
  });
  return traffic;
}

/** A free-tier usage answer for a recorded clan: its trees, and the profiles they hold. */
function freeUsage(reads: Map<string, Reply>, clanId: number) {
  const data = <T>(key: string) =>
    (reads.get(readKey(key))?.body as { data?: T } | undefined)?.data;
  const trees = data<{ totalElements: number; content: { id: number }[] }>(
    `/family-trees?clanId=${clanId}&page=0&size=50`,
  );
  const memberCount = (trees?.content ?? []).reduce(
    (sum, tree) =>
      sum +
      (data<{ totalElements: number }>(`/family-trees/${tree.id}/members/search?page=0&size=1`)
        ?.totalElements ?? 0),
    0,
  );
  return {
    subscription: {
      clanId,
      planCode: 'FREE',
      startsAt: null,
      endsAt: null,
      maxTrees: 100,
      maxMembers: 100_000,
    },
    treeCount: trees?.totalElements ?? 0,
    memberCount,
    treesExceeded: false,
    membersExceeded: false,
  };
}

/** Answer with the standard envelope. */
export const answer = (status: number, data: unknown, errorCode?: string): Handler => {
  return (route) => route.fulfill({ status, json: envelope(status, data, errorCode) });
};

export function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    // A refused read is logged by the browser itself; the screen state is asserted instead.
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text()))
      problems.push(message.text());
  });
  return problems;
}

/**
 * Signs in through the login form. `start` opens another address first (a protected one sends the
 * visitor to the form and back afterwards); `landing` is where the form must lead.
 */
export async function signIn(
  page: Page,
  rec: Recording,
  options: { start?: string; landing?: RegExp } = {},
) {
  await page.clock.setFixedTime(new Date(rec.meta.recordedAt));
  await page.goto(options.start ?? '/login');
  await expect(page).toHaveURL(/\/login(\?|$)/);
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(rec.meta.user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('StitchContract2026!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(options.landing ?? /\/dashboard$/);
  // Several readable clans open the chooser once every clan has been checked; a single one is
  // entered directly. Either way the sidebar ends up naming the clan.
  const name = new RegExp(rec.meta.clan);
  const choice = page.locator('dialog[open], .clan-scope').getByRole('button', { name }).first();
  const chosen = page.locator('aside.desktop-sidebar').getByRole('button', { name });
  await expect(choice.or(chosen).first()).toBeVisible({ timeout: 15_000 });
  if (await choice.isVisible()) await choice.click();
  await expect(chosen).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('main h1').first()).toBeVisible();
}

/** In-app navigation: the API session lives in memory, so a reload would sign out by design. */
export async function go(page: Page, target: string) {
  await page.evaluate((path) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, target);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('main .workspace-skeleton, main .page-skeleton')).toHaveCount(0, {
    timeout: 15_000,
  });
}

/**
 * Records every label the first button matching `labels` shows from now on, then 'không còn'
 * once it has left the page. A save button must go straight from busy to gone: coming back to
 * life in between is the moment a second click saved twice (round 7, P0-1).
 */
export async function watchButton(page: Page, labels: RegExp) {
  await page.evaluate((source) => {
    const pattern = new RegExp(source);
    const seen: string[] = [];
    (window as unknown as { buttonLabels: string[] }).buttonLabels = seen;
    const read = () => {
      const button = [...document.querySelectorAll('button')].find((item) =>
        pattern.test(item.textContent?.trim() ?? ''),
      );
      const label = button?.textContent?.trim() ?? 'không còn';
      if (seen.at(-1) !== label) seen.push(label);
    };
    read();
    new MutationObserver(read).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, labels.source);
  return () => page.evaluate(() => (window as unknown as { buttonLabels: string[] }).buttonLabels);
}

/** Answers writes to `url` (a glob) `ms` later, as a busy server would (round 7 used 60 ms). */
export async function slowWrites(page: Page, url: string, ms: number) {
  await page.route(url, async (route) => {
    if (route.request().method() !== 'GET') await new Promise((resolve) => setTimeout(resolve, ms));
    await route.fallback();
  });
}

export async function expectPlainWords(page: Page, where: string) {
  // Links shown for copying (the member or guest address of the clan page) are content.
  const text = (await page.locator('body').innerText()).replace(/https?:\/\/\S+/g, ' ');
  expect.soft(text.match(technicalWords)?.[0], `${where}: technical wording`).toBeUndefined();
  expect.soft(text.match(technicalCodes)?.[0], `${where}: raw code`).toBeUndefined();
}

/** The page never grows sideways at desktop width. */
export async function expectNoSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}
