import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Live journeys against the separately owned loopback H2 backend (127.0.0.1:18081) and the local
 * test mailbox (127.0.0.1:18082). Every account, clan and record is fictional and created by the
 * test itself; nothing here may point at a shared or production server.
 */
export const backendOrigin = 'http://127.0.0.1:18081';
export const mailboxOrigin = 'http://127.0.0.1:18082';
const ownedUiOrigins = ['http://127.0.0.1:5210', 'http://127.0.0.1:5211', 'http://127.0.0.1:5220'];

export function assertOwnedLoopback(baseURL?: string) {
  const ui = new URL(baseURL ?? 'about:blank');
  if (
    !ownedUiOrigins.includes(ui.origin) ||
    ui.username ||
    ui.password ||
    ui.search ||
    ui.hash ||
    !['', '/'].includes(ui.pathname)
  )
    throw new Error(
      'Live tests need the owned loopback FE (5210/5211/5220), H2 18081 and mailbox.',
    );
}

/** Only `fe-…@example.test` addresses reach the local test mailbox. */
export function fixtureEmail() {
  return `fe-${randomUUID().replaceAll('-', '').slice(0, 16)}@example.test`;
}
export const suffixOf = (email: string) => email.slice(3, 15);

export type Tokens = { accessToken: string; refreshToken: string; user: { id: number } };

export async function call<T>(
  request: APIRequestContext,
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  data?: unknown,
  accessToken?: string,
  expected = method === 'POST' ? 201 : 200,
): Promise<T> {
  if (!path.startsWith('/') || path.startsWith('//') || /[\\#\r\n]/.test(path))
    throw new Error('Unsafe live API test path.');
  const response = await request.fetch(`${backendOrigin}/api/v1${path}`, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    maxRedirects: 0,
  });
  // Never attach raw bodies: sign-in answers carry credentials.
  expect(response.status(), `${method} ${path} HTTP status`).toBe(expected);
  if (response.status() === 204) return undefined as T;
  return ((await response.json()) as { data: T }).data;
}

export async function waitForOtp(request: APIRequestContext, email: string, after?: unknown) {
  if (!/^fe-[a-z0-9]+@example\.test$/.test(email))
    throw new Error('Refusing to read mail for a non-fixture account.');
  let otp = '';
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `${mailboxOrigin}/otp?email=${encodeURIComponent(email)}`,
          { maxRedirects: 0 },
        );
        if (response.status() !== 200) return false;
        const message = (await response.json()) as { otp?: string; receivedAt?: unknown };
        if (!message.otp || !/^\d{6}$/.test(message.otp)) return false;
        if (after !== undefined && message.receivedAt === after) return false;
        otp = message.otp;
        return true;
      },
      { message: 'Await the OTP in the owned local test mailbox', timeout: 15_000 },
    )
    .toBe(true);
  return otp;
}

/** Register through the API, verify with the emailed code and sign in. */
export async function register(
  request: APIRequestContext,
  email: string,
  password: string,
  fullName: string,
) {
  await call(request, '/auth/register', 'POST', { email, password, fullName });
  const otp = await waitForOtp(request, email);
  await call(request, '/auth/verify-email', 'POST', { email, otp }, undefined, 200);
  return apiLogin(request, email, password);
}

export function apiLogin(request: APIRequestContext, email: string, password: string) {
  return call<Tokens>(request, '/auth/login', 'POST', { email, password }, undefined, 200);
}

/**
 * Sign in through the Stitch login screen. With `clan`, end inside that clan: the chooser opens
 * when several clans are readable, a single clan is entered directly.
 */
export async function uiLogin(page: Page, email: string, password: string, clan?: string) {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  const completion = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/auth/login' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  const response = await completion;
  expect(response.status(), 'Real sign-in HTTP status').toBe(200);
  const tokens = ((await response.json()) as { data: Tokens }).data;
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('main h1').first()).toBeVisible();
  if (!clan) return tokens;
  const name = new RegExp(clan.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const choice = page.locator('dialog[open], .clan-scope').getByRole('button', { name }).first();
  const chosen = page.locator('aside.desktop-sidebar').getByRole('button', { name });
  await expect(choice.or(chosen).first()).toBeVisible({ timeout: 20_000 });
  if (await choice.isVisible()) await choice.click();
  await expect(chosen).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  return tokens;
}

export async function uiLogout(page: Page) {
  await page.locator('aside.desktop-sidebar').getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).not.toHaveURL(/\/dashboard|\/events|\/website|\/administration/);
}

/** Booleans only, so a failing check never prints a live credential. */
export async function expectNoPersistedTokens(page: Page, tokens: Tokens) {
  const clean = await page.evaluate(
    ({ accessToken, refreshToken }) => {
      const stored = JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } });
      return (
        !stored.includes(accessToken) &&
        !stored.includes(refreshToken) &&
        !location.href.includes(accessToken) &&
        !location.href.includes(refreshToken)
      );
    },
    { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken },
  );
  expect(clean, 'Live credentials are neither stored nor placed in the address').toBe(true);
}
